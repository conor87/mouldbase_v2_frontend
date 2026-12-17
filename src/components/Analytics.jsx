import { useEffect, useState, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { API_BASE } from "../config/api.js";
import { getCurrentUser } from "../auth.js";
import {
  BarChart3, Save, RotateCcw, ChevronDown, ChevronUp, Clock,
  Loader2, Cpu, ScrollText, Wrench, LogIn, Plus, Pencil, Trash2, X, Factory, ClipboardList,
} from "lucide-react";
import Navbar from "./Navbar.jsx";

const authHeaders = () => {
  const token = localStorage.getItem("access_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const formatMinutes = (mins) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
};

const formatProductionEntryLabel = (entry) => {
  const name = entry.workstation_name || `Stanowisko #${entry.workstation_id}`;
  const parts = [name];
  if (entry.order_number) parts.push(entry.order_number);
  if (entry.order_team) parts.push(entry.order_team);
  if (entry.order_product_name) parts.push(entry.order_product_name);
  return parts.join(" | ");
};

const formatMachineEntryLabel = (entry) => {
  const operation = `Op ${entry.operation_no ?? entry.operation_id}`;
  const parts = [];
  if (entry.order_number) parts.push(entry.order_number);
  if (entry.order_team) parts.push(entry.order_team);
  if (entry.order_product_name) parts.push(entry.order_product_name);
  if (entry.detail_name) parts.push(entry.detail_name);
  parts.push(operation);
  if (entry.username) parts.push(entry.username);
  return parts.join(" | ");
};

const todayStr = () => new Date().toISOString().slice(0, 10);

const sortByUsername = (items) =>
  [...items].sort((a, b) => (a.username || "").localeCompare(b.username || "", "pl", { sensitivity: "base" }));

const LOGS_PAGE_SIZE = 50;

const paginateRows = (rows, page, pageSize = LOGS_PAGE_SIZE) => {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, total);

  return {
    rows: rows.slice(startIndex, endIndex),
    total,
    totalPages,
    safePage,
    startItem: total ? startIndex + 1 : 0,
    endItem: endIndex,
  };
};

const tabs = [
  { id: "reports", label: "Raporty", icon: ClipboardList },
  { id: "machines", label: "Maszyny", icon: Cpu },
  { id: "operators", label: "Operatorzy", icon: Factory },
  { id: "service", label: "Serwis", icon: Wrench },
  { id: "production_logs", label: "Logi produkcji", icon: ScrollText },
  { id: "service_logs", label: "Logi serwisu", icon: Wrench },
  { id: "session_logs", label: "Logi sesji MES", icon: LogIn },
];

const DataTable = ({ columns, rows, getRowKey, showEmptyTable = false }) => {
  if (!rows.length && !showEmptyTable) {
    return <div className="text-sm text-slate-400">Brak rekordów.</div>;
  }
  return (
    <div className="overflow-x-auto border border-slate-700 rounded-lg">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-900/60 text-slate-300">
          <tr>
            {columns.map((col) => (
              <th key={col.key} className="px-3 py-2 text-center font-medium">{col.header}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700">
          {rows.length === 0 && (
            <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-slate-400">Brak raportów dla wybranego okresu.</td></tr>
          )}
          {rows.map((row, index) => (
            <tr key={getRowKey(row, index)} className="hover:bg-slate-800/40">
              {columns.map((col) => (
                <td key={col.key} className="px-3 py-2 text-slate-200 text-center">
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const PaginationControls = ({ pageData, onPageChange }) => {
  if (pageData.totalPages <= 1) return null;

  const { safePage, totalPages, startItem, endItem, total } = pageData;

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-400">
      <span>
        Pokazano {startItem}-{endItem} z {total}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 transition hover:border-slate-500 disabled:opacity-40 disabled:hover:border-slate-700"
        >
          Poprzednia
        </button>
        <span className="px-2 text-slate-300">
          {safePage} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 transition hover:border-slate-500 disabled:opacity-40 disabled:hover:border-slate-700"
        >
          Następna
        </button>
      </div>
    </div>
  );
};

const UserFilter = ({ value, users, onChange }) => (
  <label className="flex flex-col gap-1 text-xs text-slate-400 sm:w-64">
    Użytkownik
    <select
      className="px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Wszyscy użytkownicy</option>
      {users.map((u) => (
        <option key={u.id} value={u.id}>{u.username}</option>
      ))}
    </select>
  </label>
);

// ===== Shared accordion card component =====
function CardRow({
  id, label, icon: Icon, source, edited, total, isOpen, onToggle,
  entries, entryKey, entryLabel, canEdit, onSlider, onSave, onReset, isSaving, renderExtra,
}) {
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-750 transition text-left"
      >
        <div className="flex items-center gap-3">
          <Icon className="w-5 h-5 text-slate-400" />
          <span className="font-medium text-white">{label}</span>
          <span
            className={`text-xs px-2 py-0.5 rounded-full ${
              source === "saved"
                ? "bg-green-900/50 text-green-300 border border-green-700"
                : "bg-yellow-900/50 text-yellow-300 border border-yellow-700"
            }`}
          >
            {source === "saved" ? "zapisane" : "z logów"}
          </span>
          {edited && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-orange-900/50 text-orange-300 border border-orange-700">
              edytowane
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-sm text-slate-300">
            <Clock className="w-4 h-4" />
            <span className="font-mono">{formatMinutes(total)}</span>
          </div>
          {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-slate-700 px-4 py-4">
          <div className="space-y-4">
            {entries.map((entry) => (
              <div key={entry[entryKey]} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-300">{entryLabel(entry)}</span>
                  <span className="font-mono text-slate-200 text-sm min-w-[70px] text-right">
                    {formatMinutes(entry.minutes)}
                  </span>
                </div>
                {canEdit ? (
                  <input
                    type="range"
                    min={0}
                    max={720}
                    step={5}
                    value={entry.minutes}
                    onChange={(e) => onSlider(id, entry[entryKey], parseInt(e.target.value, 10))}
                    className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                  />
                ) : (
                  <div className="w-full bg-slate-700 rounded-full h-2">
                    <div
                      className="bg-blue-500 h-2 rounded-full"
                      style={{ width: `${Math.min((entry.minutes / 480) * 100, 100)}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-700 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-300">Łącznie:</span>
            <span className="font-mono text-lg text-white">{formatMinutes(total)}</span>
          </div>

          {renderExtra && renderExtra()}

          {canEdit && (
            <div className="mt-4 flex gap-3">
              <button
                onClick={onSave}
                disabled={isSaving}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Zapisz kartę
              </button>
              <button
                onClick={onReset}
                disabled={isSaving}
                className="flex items-center gap-2 px-4 py-2 bg-slate-600 hover:bg-slate-500 text-white rounded-lg text-sm font-medium transition disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                Resetuj kartę
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Analytics() {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get("tab");
    return tabs.some((item) => item.id === tab) ? tab : "machines";
  });
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState({});

  // Workers state
  const [workers, setWorkers] = useState([]);
  const [expandedWorker, setExpandedWorker] = useState(null);
  const [workerEdits, setWorkerEdits] = useState({});
  const [workerView, setWorkerView] = useState("chart");
  const [workerCalendar, setWorkerCalendar] = useState({ days: [], workers: [] });
  const [workerCalendarLoading, setWorkerCalendarLoading] = useState(false);

  // Machines state
  const [machines, setMachines] = useState([]);
  const [shiftReports, setShiftReports] = useState([]);
  const [reportDate, setReportDate] = useState("");
  const [sendingReport, setSendingReport] = useState(false);

  const sendReportEmail = async () => {
    if (!reportDate) return;
    setSendingReport(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/report-email/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ report_date: reportDate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Nie udało się wysłać raportu.");
      setMessage(`Wysłano raport z ${reportDate}: ${data.reports} pozycji do ${data.recipients} odbiorców.`);
    } catch (err) { setMessage(err.message); }
    finally { setSendingReport(false); }
  };
  const [reportMouldFilter, setReportMouldFilter] = useState("");
  const [expandedMachine, setExpandedMachine] = useState(null);
  const [machineEdits, setMachineEdits] = useState({});

  // Service workers state
  const [serviceWorkers, setServiceWorkers] = useState([]);
  const [expandedServiceWorker, setExpandedServiceWorker] = useState(null);
  const [serviceWorkerEdits, setServiceWorkerEdits] = useState({});

  // Operators state
  const [operators, setOperators] = useState([]);
  const [expandedOperator, setExpandedOperator] = useState(null);

  // Logs state
  const [allUsers, setAllUsers] = useState([]);
  const [allWorkstations, setAllWorkstations] = useState([]);
  const [productionLogs, setProductionLogs] = useState([]);
  const [serviceLogs, setServiceLogs] = useState([]);
  const [sessionLogs, setSessionLogs] = useState([]);
  const [productionLogsPage, setProductionLogsPage] = useState(1);
  const [serviceLogsPage, setServiceLogsPage] = useState(1);
  const [sessionLogsPage, setSessionLogsPage] = useState(1);
  const [productionLogsUserFilter, setProductionLogsUserFilter] = useState("");
  const [serviceLogsUserFilter, setServiceLogsUserFilter] = useState("");
  const [sessionLogsUserFilter, setSessionLogsUserFilter] = useState("");
  const [logsLoading, setLogsLoading] = useState(false);

  // Production log form state
  const emptyProdLogForm = {
    operation_id: "", status_id: "", workstation_id: "", user_id: "", note: "", created_at: "",
  };
  const [prodLogForm, setProdLogForm] = useState(emptyProdLogForm);
  const [editingProdLogId, setEditingProdLogId] = useState(null);
  const [prodLogFormOpen, setProdLogFormOpen] = useState(false);

  // Service log form state
  const emptyServiceLogForm = {
    operator: "", created_at: "", status_service: "", mould_number: "",
    mes_activ_service_id: "", mes_activ_changeover_id: "", status_changeover: "",
  };
  const [serviceLogForm, setServiceLogForm] = useState(emptyServiceLogForm);
  const [editingServiceLogId, setEditingServiceLogId] = useState(null);
  const [serviceLogFormOpen, setServiceLogFormOpen] = useState(false);

  // Moulds list for searchable select
  const [allMoulds, setAllMoulds] = useState([]);
  const [mouldSearch, setMouldSearch] = useState("");
  const [mouldDropdownOpen, setMouldDropdownOpen] = useState(false);

  const user = getCurrentUser();
  const role = user?.role;
  const canEdit = role === "admin" || role === "admindn" || role === "superadmin";

  // Fetch moulds list once
  useEffect(() => {
    fetch(`${API_BASE}/moulds`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.results ?? data?.data ?? [];
        setAllMoulds(list.map((m) => m.mould_number).filter(Boolean).sort());
      })
      .catch(() => {});
  }, []);

  // ===== Fetch =====
  const fetchWorkers = useCallback(async () => {
    if (!selectedDate) return;
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/analytics/worker-cards?date=${selectedDate}`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const wData = (data.workers || []).map((w) => ({
        ...w,
        entries: w.entries.map((e) => ({ ...e, _key: `${e.workstation_id}_${e.order_number || e.order_id || Math.random()}_${e.order_team || ""}_${e.order_product_name || ""}` })),
      }));
      setWorkers(sortByUsername(wData));
      setWorkerEdits({});
    } catch {
      setMessage("Błąd pobierania danych pracowników.");
      setWorkers([]);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  const fetchWorkerCalendar = useCallback(async () => {
    if (!selectedDate) return;
    setWorkerCalendarLoading(true);
    setMessage(null);
    try {
      const month = selectedDate.slice(0, 7);
      const res = await fetch(`${API_BASE}/analytics/worker-calendar?month=${month}`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setWorkerCalendar({
        days: data.days || [],
        workers: data.workers || [],
      });
    } catch {
      setMessage("Błąd pobierania kalendarza pracowników.");
      setWorkerCalendar({ days: [], workers: [] });
    } finally {
      setWorkerCalendarLoading(false);
    }
  }, [selectedDate]);

  const fetchMachines = useCallback(async () => {
    if (!selectedDate) return;
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/analytics/machine-cards?date=${selectedDate}`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const mData = (data.machines || []).map((m) => ({
        ...m,
        entries: m.entries.map((e) => ({ ...e, _key: `${e.operation_id}_${e.user_id || 'no_user'}` })),
      }));
      setMachines(mData);
      setMachineEdits({});
    } catch {
      setMessage("Błąd pobierania danych maszyn.");
      setMachines([]);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  const fetchServiceWorkers = useCallback(async () => {
    if (!selectedDate) return;
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/analytics/service-cards?date=${selectedDate}`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const workers = (data.workers || []).map((w) => ({
        ...w,
        entries: w.entries.map((e) => ({ ...e, _key: `${e.activity_type}|${e.mould_number || ""}` })),
      }));
      setServiceWorkers(sortByUsername(workers));
      setServiceWorkerEdits({});
    } catch {
      setMessage("Błąd pobierania danych serwisu.");
      setServiceWorkers([]);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  const fetchOperators = useCallback(async (showLoading = true) => {
    if (!selectedDate) return;
    if (showLoading) setLoading(true);
    if (showLoading) setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/analytics/machine-cards?date=${selectedDate}`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const workersById = new Map();
      (data.machines || []).forEach((machine) => {
        (machine.entries || []).forEach((entry) => {
          if (!entry.user_id || entry.minutes <= 0) return;
          const worker = workersById.get(entry.user_id) || {
            user_id: entry.user_id,
            username: entry.username || `User #${entry.user_id}`,
            source: machine.source,
            log_total_minutes: data.operator_totals?.[entry.user_id],
            entriesByKey: new Map(),
          };
          if (machine.source === "saved") worker.source = "saved";

          const key = [
            machine.workstation_id,
            entry.order_number || "",
            entry.order_team || "",
            entry.order_product_name || "",
          ].join("|");
          const current = worker.entriesByKey.get(key);
          const next = {
            workstation_id: machine.workstation_id,
            workstation_name: machine.workstation_name,
            order_number: entry.order_number,
            order_team: entry.order_team,
            order_product_name: entry.order_product_name,
            minutes: (current?.minutes || 0) + entry.minutes,
          };
          next._key = `${next.workstation_id}_${next.order_number || ""}_${next.order_team || ""}_${next.order_product_name || ""}`;
          worker.entriesByKey.set(key, next);
          workersById.set(entry.user_id, worker);
        });
      });

      const opData = Array.from(workersById.values()).map(({ entriesByKey, ...worker }) => ({
        ...worker,
        entries: Array.from(entriesByKey.values()),
      }));
      setOperators(sortByUsername(opData));
    } catch {
      setMessage("Błąd pobierania danych operatorów.");
      setOperators([]);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [selectedDate]);

  const fetchProductionLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const [logsRes, usersRes, wsRes] = await Promise.all([
        fetch(`${API_BASE}/production/logs`, { headers: authHeaders() }),
        fetch(`${API_BASE}/production/users`, { headers: authHeaders() }),
        fetch(`${API_BASE}/production/workstations`, { headers: authHeaders() }),
      ]);
      if (!logsRes.ok) throw new Error();
      const logsData = await logsRes.json();
      setProductionLogs(Array.isArray(logsData) ? logsData : []);
      if (usersRes.ok) {
        const ud = await usersRes.json();
        const list = Array.isArray(ud) ? ud : ud?.results ?? ud?.data ?? [];
        setAllUsers(list);
      }
      if (wsRes.ok) {
        const wd = await wsRes.json();
        const list = Array.isArray(wd) ? wd : wd?.results ?? wd?.data ?? [];
        setAllWorkstations(list);
      }
    } catch { setProductionLogs([]); }
    finally { setLogsLoading(false); }
  }, []);

  const fetchServiceLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/service/logs`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setServiceLogs(Array.isArray(data) ? data : []);
    } catch { setServiceLogs([]); }
    finally { setLogsLoading(false); }
  }, []);

  const fetchSessionLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/mes-session/logs`, { headers: authHeaders() });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setSessionLogs(Array.isArray(data) ? data : []);
    } catch { setSessionLogs([]); }
    finally { setLogsLoading(false); }
  }, []);

  const fetchShiftReports = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const query = reportDate ? `?report_date=${encodeURIComponent(reportDate)}` : "";
      const sources = [
        { name: "produkcji", url: `${API_BASE}/machine-shift-reports/${query}` },
        { name: "serwisu", url: `${API_BASE}/service-shift-reports/${query}` },
      ];
      const results = await Promise.allSettled(sources.map(async (source) => {
        const res = await fetch(source.url, { headers: authHeaders() });
        if (!res.ok) throw new Error(`Nie udało się pobrać raportów ${source.name} (HTTP ${res.status}).`);
        return res.json();
      }));
      const production = results[0].status === "fulfilled" && Array.isArray(results[0].value) ? results[0].value : [];
      const service = results[1].status === "fulfilled" && Array.isArray(results[1].value) ? results[1].value : [];
      setShiftReports([
        ...production.map((row) => ({ ...row, report_key: `production-${row.id}`, report_kind: "Produkcja", order_label: row.order_number })),
        ...service.map((row) => ({ ...row, report_key: `service-${row.id}`, report_kind: row.item_type === "changeover" ? "Przezbrojenie" : "Serwis", order_label: row.moulds?.length ? (row.item_type === "changeover" ? `Przezbrojenie #${row.item_id}` : "Serwis formy") : row.title })),
      ].sort((a, b) => {
        const byDate = b.report_date.localeCompare(a.report_date);
        if (byDate) return byDate;
        const aMachine = a.report_kind === "Produkcja";
        const bMachine = b.report_kind === "Produkcja";
        if (aMachine !== bMachine) return aMachine ? -1 : 1;
        const aKey = aMachine ? a.workstation_names : a.operator_name;
        const bKey = bMachine ? b.workstation_names : b.operator_name;
        return (aKey || "").localeCompare(bKey || "", "pl", { sensitivity: "base" })
          || (a.order_label || "").localeCompare(b.order_label || "", "pl", { sensitivity: "base" });
      }));
      const errors = results.filter((result) => result.status === "rejected").map((result) => result.reason?.message || "Błąd pobierania raportów.");
      if (errors.length) setMessage(errors.join(" "));
    } catch (err) {
      setShiftReports([]);
      setMessage(err.message);
    } finally {
      setLoading(false);
    }
  }, [reportDate]);

  const fetchData = useCallback(() => {
    if (activeTab === "reports") return fetchShiftReports();
    if (activeTab === "machines") return fetchMachines();
    if (activeTab === "service") return fetchServiceWorkers();
    if (activeTab === "operators") return fetchOperators();
    if (activeTab === "production_logs") return fetchProductionLogs();
    if (activeTab === "service_logs") return fetchServiceLogs();
    if (activeTab === "session_logs") return fetchSessionLogs();
  }, [activeTab, fetchMachines, fetchServiceWorkers, fetchOperators, fetchProductionLogs, fetchServiceLogs, fetchSessionLogs, fetchShiftReports]);

  useEffect(() => {
    if (selectedDate) fetchData();
  }, [selectedDate, fetchData]);

  const refreshCurrentView = () => {
    return fetchData();
  };

  const computeProportional = (entries) => {
    const totalRaw = entries.reduce((s, e) => s + e.minutes, 0);
    if (totalRaw === 0) return { segments: [], resultTotal: 0 };
    const workstationTotals = entries.reduce((acc, entry) => {
      const key = entry.workstation_id || entry._key;
      acc[key] = (acc[key] || 0) + entry.minutes;
      return acc;
    }, {});
    const resultTotal = Math.max(...Object.values(workstationTotals));
    const segments = entries
      .filter((e) => e.minutes > 0)
      .map((e, i) => ({
        ...e,
        proportional: Math.round((e.minutes / totalRaw) * resultTotal),
        color: MACHINE_COLORS[i % MACHINE_COLORS.length],
      }));
    return { segments, resultTotal };
  };

  // ===== Workers logic =====
  const getWorkerEntries = (w) => workerEdits[w.user_id] || w.entries;
  const getWorkerTotal = (w) => computeProportional(getWorkerEntries(w)).resultTotal;

  const handleWorkerSlider = (userId, keyVal, mins) => {
    setWorkerEdits((prev) => {
      const worker = workers.find((w) => w.user_id === userId);
      const cur = prev[userId] || worker.entries.map((e) => ({ ...e }));
      return { ...prev, [userId]: cur.map((e) => e._key === keyVal ? { ...e, minutes: mins } : e) };
    });
  };

  const saveWorker = async (worker) => {
    const entries = getWorkerEntries(worker);
    setSaving((p) => ({ ...p, [`w${worker.user_id}`]: true }));
    try {
      const res = await fetch(`${API_BASE}/analytics/worker-cards`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          user_id: worker.user_id,
          date: selectedDate,
          entries: entries.map((e) => ({ workstation_id: e.workstation_id, order_number: e.order_number || null, minutes: e.minutes })),
        }),
      });
      if (!res.ok) throw new Error();
      setMessage(`Zapisano kartę: ${worker.username}`);
      await fetchWorkers();
    } catch {
      setMessage(`Błąd zapisu: ${worker.username}`);
    } finally {
      setSaving((p) => ({ ...p, [`w${worker.user_id}`]: false }));
    }
  };

  const resetWorker = async (worker) => {
    setSaving((p) => ({ ...p, [`w${worker.user_id}`]: true }));
    try {
      const res = await fetch(
        `${API_BASE}/analytics/worker-cards?user_id=${worker.user_id}&date=${selectedDate}`,
        { method: "DELETE", headers: authHeaders() }
      );
      if (!res.ok) throw new Error();
      setMessage(`Zresetowano kartę: ${worker.username}`);
      setWorkerEdits((p) => { const c = { ...p }; delete c[worker.user_id]; return c; });
      await fetchWorkers();
    } catch {
      setMessage(`Błąd resetowania: ${worker.username}`);
    } finally {
      setSaving((p) => ({ ...p, [`w${worker.user_id}`]: false }));
    }
  };

  // ===== Machines logic =====
  const getMachineEntries = (m) => machineEdits[m.workstation_id] || m.entries;
  const getMachineTotal = (m) => getMachineEntries(m).reduce((s, e) => s + e.minutes, 0);

  const handleMachineSlider = (wsId, keyVal, mins) => {
    setMachineEdits((prev) => {
      const machine = machines.find((m) => m.workstation_id === wsId);
      const cur = prev[wsId] || machine.entries.map((e) => ({ ...e }));
      return { ...prev, [wsId]: cur.map((e) => e._key === keyVal ? { ...e, minutes: mins } : e) };
    });
  };

  const saveMachine = async (machine) => {
    const entries = getMachineEntries(machine);
    setSaving((p) => ({ ...p, [`m${machine.workstation_id}`]: true }));
    try {
      const res = await fetch(`${API_BASE}/analytics/machine-cards`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          workstation_id: machine.workstation_id,
          date: selectedDate,
          entries: entries.map((e) => ({ operation_id: e.operation_id, user_id: e.user_id || null, minutes: e.minutes })),
        }),
      });
      if (!res.ok) throw new Error();
      setMessage(`Zapisano kartę: ${machine.workstation_name}`);
      await fetchMachines();
      await fetchOperators(false);
    } catch {
      setMessage(`Błąd zapisu: ${machine.workstation_name}`);
    } finally {
      setSaving((p) => ({ ...p, [`m${machine.workstation_id}`]: false }));
    }
  };

  const resetMachine = async (machine) => {
    setSaving((p) => ({ ...p, [`m${machine.workstation_id}`]: true }));
    try {
      const res = await fetch(
        `${API_BASE}/analytics/machine-cards?workstation_id=${machine.workstation_id}&date=${selectedDate}`,
        { method: "DELETE", headers: authHeaders() }
      );
      if (!res.ok) throw new Error();
      setMessage(`Zresetowano kartę: ${machine.workstation_name}`);
      setMachineEdits((p) => { const c = { ...p }; delete c[machine.workstation_id]; return c; });
      await fetchMachines();
      await fetchOperators(false);
    } catch {
      setMessage(`Błąd resetowania: ${machine.workstation_name}`);
    } finally {
      setSaving((p) => ({ ...p, [`m${machine.workstation_id}`]: false }));
    }
  };

  // ===== Service workers logic =====
  const getServiceEntries = (w) => serviceWorkerEdits[w.user_id] || w.entries;
  const getServiceTotal = (w) => getServiceEntries(w).reduce((s, e) => s + e.minutes, 0);

  const handleServiceSlider = (userId, keyVal, mins) => {
    setServiceWorkerEdits((prev) => {
      const worker = serviceWorkers.find((w) => w.user_id === userId);
      const cur = prev[userId] || worker.entries.map((e) => ({ ...e }));
      return { ...prev, [userId]: cur.map((e) => e._key === keyVal ? { ...e, minutes: mins } : e) };
    });
  };

  const saveServiceWorker = async (worker) => {
    const entries = getServiceEntries(worker);
    setSaving((p) => ({ ...p, [`s${worker.user_id}`]: true }));
    try {
      const res = await fetch(`${API_BASE}/analytics/service-cards`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          user_id: worker.user_id,
          date: selectedDate,
          entries: entries.map((e) => ({ activity_type: e.activity_type, mould_number: e.mould_number || null, minutes: e.minutes })),
        }),
      });
      if (!res.ok) throw new Error();
      setMessage(`Zapisano kartę serwisu: ${worker.username}`);
      await fetchServiceWorkers();
    } catch {
      setMessage(`Błąd zapisu: ${worker.username}`);
    } finally {
      setSaving((p) => ({ ...p, [`s${worker.user_id}`]: false }));
    }
  };

  const resetServiceWorker = async (worker) => {
    setSaving((p) => ({ ...p, [`s${worker.user_id}`]: true }));
    try {
      const res = await fetch(
        `${API_BASE}/analytics/service-cards?user_id=${worker.user_id}&date=${selectedDate}`,
        { method: "DELETE", headers: authHeaders() }
      );
      if (!res.ok) throw new Error();
      setMessage(`Zresetowano kartę serwisu: ${worker.username}`);
      setServiceWorkerEdits((p) => { const c = { ...p }; delete c[worker.user_id]; return c; });
      await fetchServiceWorkers();
    } catch {
      setMessage(`Błąd resetowania: ${worker.username}`);
    } finally {
      setSaving((p) => ({ ...p, [`s${worker.user_id}`]: false }));
    }
  };

  // ===== Shared proportional bar =====
  const MACHINE_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4", "#f97316"];

  const renderProportionalBar = (entries, nameKeyOrFn) => {
    const { segments, resultTotal } = computeProportional(entries);
    if (segments.length <= 1) return null;
    return (
      <div className="mt-4 pt-3 border-t border-slate-700">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-slate-300">Rezultat (proporcjonalny):</span>
          <span className="font-mono text-lg text-white">{formatMinutes(resultTotal)}</span>
        </div>
        <div className="flex w-full h-6 rounded-lg overflow-hidden bg-slate-700">
          {segments.map((seg) => {
            const widthPct = resultTotal > 0 ? (seg.proportional / resultTotal) * 100 : 0;
            const name = typeof nameKeyOrFn === "function" ? nameKeyOrFn(seg) : (seg[nameKeyOrFn] || `#${seg.workstation_id || seg._key || "?"}`);
            return (
              <div
                key={seg._key || `${seg.workstation_id}_${seg.order_number || seg.operation_id || name}`}
                className="h-full flex items-center justify-center text-xs font-medium text-white/90 transition-all duration-300"
                style={{ width: `${widthPct}%`, backgroundColor: seg.color }}
                title={`${name}: ${formatMinutes(seg.proportional)}`}
              >
                {widthPct > 12 ? formatMinutes(seg.proportional) : ""}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-3 mt-2">
          {segments.map((seg) => {
            const name = typeof nameKeyOrFn === "function" ? nameKeyOrFn(seg) : (seg[nameKeyOrFn] || `#${seg.workstation_id || seg._key || "?"}`);
            return (
              <div key={seg._key || `${seg.workstation_id}_${seg.order_number || seg.operation_id || name}`} className="flex items-center gap-1.5 text-xs text-slate-400">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: seg.color }} />
                <span>{name}</span>
                <span className="font-mono text-slate-300">{formatMinutes(seg.proportional)}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderWorkerCalendar = () => {
    const days = workerCalendar.days || [];
    const rows = workerCalendar.workers || [];
    const selectedMonth = selectedDate.slice(0, 7);

    if (workerCalendarLoading) {
      return (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
          <span className="ml-3 text-slate-400">Ładowanie kalendarza...</span>
        </div>
      );
    }

    if (!rows.length) {
      return (
        <div className="text-center py-12 text-slate-400">
          Brak danych pracowników na miesiąc {selectedMonth}
        </div>
      );
    }

    return (
      <section>
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm text-slate-400">
            {rows.length} pracowników &middot; {selectedMonth}
          </div>
          <div className="text-sm text-slate-400">
            Komórka pokazuje czas pracy i zmianę.
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-700 rounded-lg">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-900/70 text-slate-300">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-900/95 px-3 py-2 text-left font-medium min-w-[190px]">
                  Pracownik
                </th>
                {days.map((day) => {
                  const dayNo = Number(day.slice(8, 10));
                  const isSelected = day === selectedDate;
                  return (
                    <th
                      key={day}
                      className={`px-2 py-2 text-center font-medium min-w-[54px] ${isSelected ? "text-blue-200 bg-blue-500/15" : ""}`}
                    >
                      {dayNo}
                    </th>
                  );
                })}
                <th className="px-3 py-2 text-right font-medium min-w-[90px]">Razem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {rows.map((worker) => {
                const dayMap = Object.fromEntries((worker.days || []).map((d) => [d.date, d]));
                return (
                  <tr key={worker.user_id} className="hover:bg-slate-800/40">
                    <td className="sticky left-0 z-10 bg-slate-800 px-3 py-2 font-medium text-white">
                      {worker.username}
                    </td>
                    {days.map((day) => {
                      const dayData = dayMap[day];
                      const minutes = dayData?.minutes || 0;
                      const shifts = dayData?.shifts || [];
                      const shiftPercentages = dayData?.shift_percentages || {};
                      const isSelected = day === selectedDate;
                      return (
                        <td key={day} className={`px-2 py-2 text-center ${isSelected ? "bg-blue-500/10" : ""}`}>
                          {minutes > 0 ? (
                            <div className="inline-flex min-w-[54px] flex-col items-center justify-center rounded-md bg-blue-500/20 px-1.5 py-1 border border-blue-500/30">
                              <span className="font-mono text-xs text-blue-100">{formatMinutes(minutes)}</span>
                              {shifts.length > 0 && (
                                <span className="mt-0.5 text-[10px] leading-tight text-blue-200">
                                  {shifts.map((shift) => `${shift} ${shiftPercentages[shift] ?? 0}%`).join(" / ")}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right font-mono text-slate-200">
                      {formatMinutes(worker.total_minutes || 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  // ===== Operators logic =====

  const getOperatorEntries = (w) => w.entries;
  const getOperatorTotal = (w) => {
    if (w.source === "logs" && Number.isFinite(w.log_total_minutes)) return w.log_total_minutes;
    const byWorkstation = new Map();
    getOperatorEntries(w).forEach((entry) => {
      byWorkstation.set(entry.workstation_id, (byWorkstation.get(entry.workstation_id) || 0) + entry.minutes);
    });
    return Math.max(0, ...byWorkstation.values());
  };


  // ===== Production log CRUD =====
  const resetProdLogForm = () => {
    setProdLogForm(emptyProdLogForm);
    setEditingProdLogId(null);
    setProdLogFormOpen(false);
  };

  const handleEditProdLog = (log) => {
    setProdLogForm({
      operation_id: log.operation_id ?? "",
      status_id: log.status_id ?? "",
      workstation_id: log.workstation_id ?? "",
      user_id: log.user_id ?? "",
      note: log.note || "",
      created_at: log.created_at || "",
    });
    setEditingProdLogId(log.id);
    setProdLogFormOpen(true);
  };

  const handleSaveProdLog = async (e) => {
    e.preventDefault();
    const payload = {
      operation_id: toIntOrNull(prodLogForm.operation_id),
      status_id: toIntOrNull(prodLogForm.status_id),
      workstation_id: toIntOrNull(prodLogForm.workstation_id),
      user_id: toIntOrNull(prodLogForm.user_id),
      note: prodLogForm.note || null,
      created_at: prodLogForm.created_at || null,
    };
    try {
      const url = editingProdLogId
        ? `${API_BASE}/production/logs/${editingProdLogId}`
        : `${API_BASE}/production/logs`;
      const res = await fetch(url, {
        method: editingProdLogId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      setMessage(editingProdLogId ? "Log produkcji zaktualizowany." : "Log produkcji dodany.");
      resetProdLogForm();
      await fetchProductionLogs();
    } catch {
      setMessage("Błąd zapisu logu produkcji.");
    }
  };

  const handleDeleteProdLog = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/production/logs/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error();
      setMessage("Log produkcji usunięty.");
      await fetchProductionLogs();
    } catch {
      setMessage("Błąd usuwania logu produkcji.");
    }
  };

  // ===== Service log CRUD =====
  const toIntOrNull = (v) => { const s = String(v ?? "").trim(); if (!s) return null; const n = parseInt(s, 10); return isNaN(n) ? null : n; };

  const resetServiceLogForm = () => {
    setServiceLogForm(emptyServiceLogForm);
    setEditingServiceLogId(null);
    setServiceLogFormOpen(false);
  };

  const handleEditServiceLog = (log) => {
    setServiceLogForm({
      operator: log.operator || "",
      created_at: log.created_at || "",
      status_service: log.status_service || "",
      mould_number: log.mould_number || "",
      mes_activ_service_id: log.mes_activ_service_id ?? "",
      mes_activ_changeover_id: log.mes_activ_changeover_id ?? "",
      status_changeover: log.status_changeover || "",
    });
    setEditingServiceLogId(log.id);
    setServiceLogFormOpen(true);
  };

  const handleSaveServiceLog = async (e) => {
    e.preventDefault();
    const payload = {
      operator: serviceLogForm.operator || null,
      created_at: serviceLogForm.created_at || null,
      status_service: serviceLogForm.status_service || null,
      mould_number: serviceLogForm.mould_number || null,
      mes_activ_service_id: toIntOrNull(serviceLogForm.mes_activ_service_id),
      mes_activ_changeover_id: toIntOrNull(serviceLogForm.mes_activ_changeover_id),
      status_changeover: serviceLogForm.status_changeover || null,
    };
    try {
      const url = editingServiceLogId
        ? `${API_BASE}/service/logs/${editingServiceLogId}`
        : `${API_BASE}/service/logs`;
      const res = await fetch(url, {
        method: editingServiceLogId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      setMessage(editingServiceLogId ? "Log zaktualizowany." : "Log dodany.");
      resetServiceLogForm();
      await fetchServiceLogs();
    } catch {
      setMessage("Błąd zapisu logu.");
    }
  };

  const handleDeleteServiceLog = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/service/logs/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error();
      setMessage("Log usunięty.");
      await fetchServiceLogs();
    } catch {
      setMessage("Błąd usuwania logu.");
    }
  };

  // Lookup maps for production logs
  const userMap = useMemo(() => Object.fromEntries(allUsers.map((u) => [u.id, u])), [allUsers]);
  const wsMap = useMemo(() => Object.fromEntries(allWorkstations.map((w) => [w.id, w])), [allWorkstations]);
  const filteredProductionLogs = useMemo(
    () => productionLogsUserFilter
      ? productionLogs.filter((row) => String(row.user_id ?? "") === productionLogsUserFilter)
      : productionLogs,
    [productionLogs, productionLogsUserFilter]
  );
  const filteredServiceLogs = useMemo(() => {
    if (!serviceLogsUserFilter) return serviceLogs;
    const username = (userMap[Number(serviceLogsUserFilter)]?.username || "").trim().toLowerCase();
    return serviceLogs.filter((row) => (row.operator || "").trim().toLowerCase() === username);
  }, [serviceLogs, serviceLogsUserFilter, userMap]);
  const filteredSessionLogs = useMemo(
    () => sessionLogsUserFilter
      ? sessionLogs.filter((row) => String(row.user_id ?? "") === sessionLogsUserFilter)
      : sessionLogs,
    [sessionLogs, sessionLogsUserFilter]
  );
  const productionLogsPageData = useMemo(
    () => paginateRows(filteredProductionLogs, productionLogsPage),
    [filteredProductionLogs, productionLogsPage]
  );
  const serviceLogsPageData = useMemo(
    () => paginateRows(filteredServiceLogs, serviceLogsPage),
    [filteredServiceLogs, serviceLogsPage]
  );
  const sessionLogsPageData = useMemo(
    () => paginateRows(filteredSessionLogs, sessionLogsPage),
    [filteredSessionLogs, sessionLogsPage]
  );
  const visibleShiftReports = useMemo(() => {
    const search = reportMouldFilter.trim().toLocaleLowerCase("pl-PL");
    if (!search) return shiftReports;
    return shiftReports.filter((row) => row.moulds?.some((mould) =>
      mould.mould_number.toLocaleLowerCase("pl-PL").includes(search)));
  }, [shiftReports, reportMouldFilter]);

  // ===== Render =====
  return (
    <div className="min-h-screen bg-slate-800/90 text-white">
      <Navbar titleOverride={<><span className="text-white">Mould</span><span className="text-blue-400">Analytics 2.0</span></>} />
      <div className="pt-20 px-6 pb-12">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <BarChart3 className="w-7 h-7 text-blue-400" />
          <h1 className="text-2xl font-bold">Analityka</h1>
        </div>

        <div className="grid grid-cols-[auto_1fr] gap-4">
          {/* Sidebar tabs */}
          <aside className="bg-slate-800/60 border border-slate-700 rounded-xl p-2 h-fit">
            <div className="flex flex-col gap-2">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    title={tab.label}
                    className={`w-10 h-10 flex items-center justify-center rounded-lg border transition ${
                      activeTab === tab.id
                        ? "bg-blue-500/20 border-blue-500 text-blue-200"
                        : "border-slate-700 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Main content */}
          <main>
            {/* Date picker */}
            <div className="bg-slate-800 rounded-xl p-4 mb-6 border border-slate-700">
              <div className="flex flex-wrap items-center gap-4">
                <label className="text-sm text-slate-300 font-medium">{activeTab === "reports" ? "Data raportu:" : "Wybierz dzień:"}</label>
                <input
                  type="date"
                  value={activeTab === "reports" ? reportDate : selectedDate}
                  onChange={(e) => activeTab === "reports" ? setReportDate(e.target.value) : setSelectedDate(e.target.value)}
                  className="bg-slate-700 text-white px-3 py-2 rounded-lg border border-slate-600 focus:border-blue-500 focus:outline-none"
                />
                {activeTab === "reports" && (
                  <button type="button" onClick={() => setReportDate("")} disabled={!reportDate}
                    className="px-3 py-2 rounded-lg border border-slate-600 text-sm text-slate-200 hover:bg-slate-700 disabled:opacity-50">
                    Wszystkie daty
                  </button>
                )}
                {activeTab === "reports" && (
                  <button type="button" onClick={sendReportEmail} disabled={!reportDate || sendingReport}
                    className="px-4 py-2 rounded-lg bg-cyan-700 text-sm font-medium text-white hover:bg-cyan-600 disabled:opacity-50">
                    {sendingReport ? "Wysyłanie..." : "Wyślij raport email"}
                  </button>
                )}
                <button
                  onClick={refreshCurrentView}
                  disabled={loading}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition disabled:opacity-50"
                >
                  {loading ? "Ładowanie..." : "Odśwież"}
                </button>
              </div>
            </div>

            {/* Message */}
            {message && (
              <div className="mb-4 px-4 py-2 rounded-lg bg-blue-900/40 border border-blue-700 text-blue-200 text-sm">
                {message}
              </div>
            )}

            {/* Loading */}
            {(loading || logsLoading) && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                <span className="ml-3 text-slate-400">Ładowanie danych...</span>
              </div>
            )}

            {activeTab === "reports" && !loading && (
              <section className="rounded-xl border border-slate-700 bg-slate-800/60 p-4">
                <h2 className="mb-4 text-xl font-bold">Raporty operatorów {reportDate ? `z ${reportDate}` : "ze wszystkich dat"} ({visibleShiftReports.length})</h2>
                <label className="mb-4 block max-w-sm text-sm text-slate-300">
                  Szukaj formy
                  <input type="search" value={reportMouldFilter} onChange={(e) => setReportMouldFilter(e.target.value)}
                    placeholder="Numer formy" className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900/60 px-3 py-2 text-white" />
                </label>
                <DataTable
                  columns={[
                    { key: "date", header: "Data", render: (row) => row.report_date },
                    { key: "shift", header: "Początek raportu", render: (row) => new Date(row.shift_started_at).toLocaleString("pl-PL") },
                    { key: "operator", header: "Operator", render: (row) => row.operator_name },
                    { key: "type", header: "Rodzaj", render: (row) => row.report_kind },
                    { key: "order", header: "Zlecenie", render: (row) => row.order_label },
                    { key: "from_mould", header: "Z formy", render: (row) => row.moulds?.find((m) => m.role === "from")?.mould_number || "—" },
                    { key: "to_mould", header: "Na formę", render: (row) => row.moulds?.find((m) => m.role === "to")?.mould_number || "—" },
                    { key: "serviced_mould", header: "Forma serwisowana", render: (row) => row.moulds?.find((m) => m.role === "serviced")?.mould_number || "—" },
                    { key: "workstation", header: "Stanowisko", render: (row) => row.workstation_names || "—" },
                    { key: "product", header: "Wyrób", render: (row) => row.product_name || "—" },
                    { key: "choice", header: "Deklaracja", render: (row) => row.is_completed ? "+ Wykona" : `${row.remaining_hours} godz. na następnej zmianie` },
                    { key: "approved", header: "Czy zatwierdzony", render: (row) => row.czy_zatwierdzony ? "Tak" : "Nie" },
                    { key: "updated", header: "Zapisano", render: (row) => new Date(row.updated_at).toLocaleString("pl-PL") },
                  ]}
                  rows={visibleShiftReports}
                  getRowKey={(row) => row.report_key}
                  showEmptyTable
                />
              </section>
            )}

            {/* ===== Machines tab ===== */}
            {activeTab === "machines" && !loading && (
              <section>
                {machines.length === 0 && selectedDate && (
                  <div className="text-center py-12 text-slate-400">
                    Brak danych maszyn na dzień {selectedDate}
                  </div>
                )}
                {machines.length > 0 && (
                  <div className="space-y-3">
                    <div className="text-sm text-slate-400 mb-2">
                      {machines.length} maszyn &middot; {selectedDate}
                    </div>
                    {machines.map((machine) => (
                      <CardRow
                        key={machine.workstation_id}
                        id={machine.workstation_id}
                        label={machine.workstation_name}
                        icon={Cpu}
                        source={machine.source}
                        edited={!!machineEdits[machine.workstation_id]}
                        total={getMachineTotal(machine)}
                        isOpen={expandedMachine === machine.workstation_id}
                        onToggle={() => setExpandedMachine(expandedMachine === machine.workstation_id ? null : machine.workstation_id)}
                        entries={getMachineEntries(machine)}
                        entryKey="_key"
                        entryLabel={formatMachineEntryLabel}
                        canEdit={canEdit}
                        onSlider={handleMachineSlider}
                        onSave={() => saveMachine(machine)}
                        onReset={() => resetMachine(machine)}
                        isSaving={saving[`m${machine.workstation_id}`]}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ===== Service tab ===== */}
            {activeTab === "service" && !loading && (
              <section>
                {serviceWorkers.length === 0 && selectedDate && (
                  <div className="text-center py-12 text-slate-400">
                    Brak danych serwisu na dzień {selectedDate}
                  </div>
                )}
                {serviceWorkers.length > 0 && (
                  <div className="space-y-3">
                    <div className="text-sm text-slate-400 mb-2">
                      {serviceWorkers.length} pracowników serwisu &middot; {selectedDate}
                    </div>
                    {serviceWorkers.map((worker) => (
                      <CardRow
                        key={worker.user_id}
                        id={worker.user_id}
                        label={worker.username}
                        icon={Wrench}
                        source={worker.source}
                        edited={!!serviceWorkerEdits[worker.user_id]}
                        total={getServiceTotal(worker)}
                        isOpen={expandedServiceWorker === worker.user_id}
                        onToggle={() => setExpandedServiceWorker(expandedServiceWorker === worker.user_id ? null : worker.user_id)}
                        entries={getServiceEntries(worker)}
                        entryKey="_key"
                        entryLabel={(e) => e.activity_label || e.activity_type}
                        canEdit={canEdit}
                        onSlider={handleServiceSlider}
                        onSave={() => saveServiceWorker(worker)}
                        onReset={() => resetServiceWorker(worker)}
                        isSaving={saving[`s${worker.user_id}`]}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ===== Operators tab ===== */}
            {activeTab === "operators" && !loading && (
              <section>
                {operators.length === 0 && selectedDate && (
                  <div className="text-center py-12 text-slate-400">
                    Brak danych operatorów na dzień {selectedDate}
                  </div>
                )}
                {operators.length > 0 && (
                  <div className="space-y-3">
                    <div className="text-sm text-slate-400 mb-2">
                      {operators.length} operatorów &middot; {selectedDate}
                    </div>
                    {operators.map((worker) => {
                      const entries = getOperatorEntries(worker);
                      const total = getOperatorTotal(worker);
                      const isOpen = expandedOperator === worker.user_id;
                      return (
                        <div key={worker.user_id} className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
                          <button
                            onClick={() => setExpandedOperator(isOpen ? null : worker.user_id)}
                            className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-750 transition text-left"
                          >
                            <div className="flex items-center gap-3">
                              <Factory className="w-5 h-5 text-slate-400" />
                              <span className="font-medium text-white">{worker.username}</span>
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full ${
                                  worker.source === "saved"
                                    ? "bg-green-900/50 text-green-300 border border-green-700"
                                    : "bg-yellow-900/50 text-yellow-300 border border-yellow-700"
                                }`}
                              >
                                {worker.source === "saved" ? "zapisane" : "z logów"}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="flex items-center gap-1.5 text-sm text-slate-300">
                                <Clock className="w-4 h-4" />
                                <span className="font-mono">{formatMinutes(total)}</span>
                              </div>
                              {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                            </div>
                          </button>

                          {isOpen && (
                            <div className="border-t border-slate-700 px-4 py-4">
                              {/* Sliders per machine */}
                              <div className="space-y-4">
                                {entries.map((entry, i) => (
                                  <div key={entry._key} className="space-y-1">
                                    <div className="flex items-center justify-between text-sm">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className="w-3 h-3 rounded-sm shrink-0"
                                          style={{ backgroundColor: MACHINE_COLORS[i % MACHINE_COLORS.length] }}
                                        />
                                        <span className="text-slate-300">
                                          {formatProductionEntryLabel(entry)}
                                        </span>
                                      </div>
                                      <span className="font-mono text-slate-200 text-sm min-w-[70px] text-right">
                                        {formatMinutes(entry.minutes)}
                                      </span>
                                    </div>
                                    <div className="w-full bg-slate-700 rounded-full h-2">
                                      <div
                                        className="bg-blue-500 h-2 rounded-full"
                                        style={{ width: `${Math.min((entry.minutes / 480) * 100, 100)}%` }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>

                              {/* Totals */}
                              <div className="mt-4 pt-3 border-t border-slate-700 flex items-center justify-between">
                                <span className="text-sm font-medium text-slate-300">Łącznie (surowe):</span>
                                <span className="font-mono text-lg text-white">{formatMinutes(total)}</span>
                              </div>

                              {/* Proportional result bar */}
                              {renderProportionalBar(entries, (e) => {
                                return formatProductionEntryLabel(e);
                              })}

                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ===== Production logs tab ===== */}
            {activeTab === "production_logs" && !logsLoading && (
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold">Logi produkcji</h2>
                  {canEdit && !prodLogFormOpen && (
                    <button
                      onClick={() => { resetProdLogForm(); setProdLogFormOpen(true); }}
                      className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition"
                    >
                      <Plus className="w-4 h-4" /> Dodaj log
                    </button>
                  )}
                </div>

                {canEdit && prodLogFormOpen && (
                  <form onSubmit={handleSaveProdLog} className="mb-6 bg-slate-800 rounded-xl border border-slate-700 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-slate-300">
                        {editingProdLogId ? "Edytuj log" : "Nowy log"}
                      </span>
                      <button type="button" onClick={resetProdLogForm} className="text-slate-400 hover:text-white">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Operacja ID</label>
                        <input type="number" className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={prodLogForm.operation_id} onChange={(e) => setProdLogForm((p) => ({ ...p, operation_id: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Status ID</label>
                        <input type="number" className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={prodLogForm.status_id} onChange={(e) => setProdLogForm((p) => ({ ...p, status_id: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Stanowisko</label>
                        <select className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={prodLogForm.workstation_id} onChange={(e) => setProdLogForm((p) => ({ ...p, workstation_id: e.target.value }))}>
                          <option value="">— wybierz —</option>
                          {allWorkstations.map((ws) => (
                            <option key={ws.id} value={ws.id}>{ws.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Użytkownik</label>
                        <select className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={prodLogForm.user_id} onChange={(e) => setProdLogForm((p) => ({ ...p, user_id: e.target.value }))}>
                          <option value="">— wybierz —</option>
                          {allUsers.map((u) => (
                            <option key={u.id} value={u.id}>{u.username}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Notatka</label>
                        <input className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={prodLogForm.note} onChange={(e) => setProdLogForm((p) => ({ ...p, note: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Data</label>
                        <input type="datetime-local" className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={prodLogForm.created_at?.replace("T", "T")?.slice(0, 16)} onChange={(e) => setProdLogForm((p) => ({ ...p, created_at: e.target.value }))} />
                      </div>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <button type="submit" className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-sm font-medium transition">
                        {editingProdLogId ? "Zapisz zmiany" : "Dodaj log"}
                      </button>
                      <button type="button" onClick={resetProdLogForm} className="px-4 py-2 rounded-lg bg-slate-600 hover:bg-slate-500 text-sm font-medium transition">
                        Anuluj
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
                  <UserFilter
                    value={productionLogsUserFilter}
                    users={allUsers}
                    onChange={(value) => { setProductionLogsUserFilter(value); setProductionLogsPage(1); }}
                  />
                  <div className="text-sm text-slate-400">
                    {filteredProductionLogs.length} rekordów
                    {productionLogsUserFilter && ` z ${productionLogs.length}`}
                  </div>
                </div>
                <DataTable
                  rows={productionLogsPageData.rows}
                  getRowKey={(row) => row.id}
                  columns={[
                    { key: "id", header: "ID" },
                    { key: "operation_id", header: "Operacja" },
                    { key: "status_id", header: "Status" },
                    { key: "workstation_id", header: "Stanowisko", render: (row) => wsMap[row.workstation_id]?.name || row.workstation_id },
                    { key: "user_id", header: "Użytkownik", render: (row) => userMap[row.user_id]?.username || row.user_id },
                    { key: "note", header: "Notatka" },
                    { key: "created_at", header: "Utworzono" },
                    ...(canEdit ? [{
                      key: "_actions",
                      header: "Akcje",
                      render: (row) => (
                        <div className="flex gap-2 justify-center">
                          <button onClick={() => handleEditProdLog(row)} className="text-blue-400 hover:text-blue-300" title="Edytuj">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteProdLog(row.id)} className="text-red-400 hover:text-red-300" title="Usuń">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ),
                    }] : []),
                  ]}
                />
                <PaginationControls pageData={productionLogsPageData} onPageChange={setProductionLogsPage} />
              </section>
            )}

            {/* ===== Service logs tab ===== */}
            {activeTab === "service_logs" && !logsLoading && (
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold">Logi serwisu</h2>
                  {canEdit && !serviceLogFormOpen && (
                    <button
                      onClick={() => { resetServiceLogForm(); setServiceLogFormOpen(true); }}
                      className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition"
                    >
                      <Plus className="w-4 h-4" /> Dodaj log
                    </button>
                  )}
                </div>

                {canEdit && serviceLogFormOpen && (
                  <form onSubmit={handleSaveServiceLog} className="mb-6 bg-slate-800 rounded-xl border border-slate-700 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-slate-300">
                        {editingServiceLogId ? "Edytuj log" : "Nowy log"}
                      </span>
                      <button type="button" onClick={resetServiceLogForm} className="text-slate-400 hover:text-white">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Operator</label>
                        <input className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={serviceLogForm.operator} onChange={(e) => setServiceLogForm((p) => ({ ...p, operator: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Data (created_at)</label>
                        <input type="datetime-local" className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={serviceLogForm.created_at?.replace("T", "T")?.slice(0, 16)} onChange={(e) => setServiceLogForm((p) => ({ ...p, created_at: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Status serwis</label>
                        <input className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={serviceLogForm.status_service} onChange={(e) => setServiceLogForm((p) => ({ ...p, status_service: e.target.value }))} />
                      </div>
                      <div className="relative">
                        <label className="block text-xs text-slate-400 mb-1">Nr formy</label>
                        <input
                          className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={mouldDropdownOpen ? mouldSearch : serviceLogForm.mould_number}
                          placeholder="Szukaj formy..."
                          onFocus={() => { setMouldSearch(serviceLogForm.mould_number); setMouldDropdownOpen(true); }}
                          onChange={(e) => { setMouldSearch(e.target.value); setMouldDropdownOpen(true); }}
                          onBlur={() => setTimeout(() => setMouldDropdownOpen(false), 150)}
                        />
                        {serviceLogForm.mould_number && !mouldDropdownOpen && (
                          <button type="button" onClick={() => { setServiceLogForm((p) => ({ ...p, mould_number: "" })); setMouldSearch(""); }}
                            className="absolute right-2 top-7 text-slate-400 hover:text-white">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {mouldDropdownOpen && (
                          <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg bg-slate-800 border border-slate-600 shadow-lg">
                            {allMoulds
                              .filter((m) => m.toLowerCase().includes((mouldSearch || "").toLowerCase()))
                              .slice(0, 50)
                              .map((m) => (
                                <button key={m} type="button"
                                  className={`w-full text-left px-3 py-1.5 text-sm hover:bg-slate-700 ${m === serviceLogForm.mould_number ? "bg-blue-600/30 text-blue-200" : "text-slate-200"}`}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => { setServiceLogForm((p) => ({ ...p, mould_number: m })); setMouldDropdownOpen(false); setMouldSearch(""); }}
                                >
                                  {m}
                                </button>
                              ))}
                            {allMoulds.filter((m) => m.toLowerCase().includes((mouldSearch || "").toLowerCase())).length === 0 && (
                              <div className="px-3 py-2 text-sm text-slate-500">Brak wyników</div>
                            )}
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Zlecenie serwisowe ID</label>
                        <input type="number" className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={serviceLogForm.mes_activ_service_id} onChange={(e) => setServiceLogForm((p) => ({ ...p, mes_activ_service_id: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Status przezbrojenia</label>
                        <input className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={serviceLogForm.status_changeover} onChange={(e) => setServiceLogForm((p) => ({ ...p, status_changeover: e.target.value }))} />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Przezbrojenie ID</label>
                        <input type="number" className="w-full px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700 text-sm focus:outline-none focus:border-blue-500"
                          value={serviceLogForm.mes_activ_changeover_id} onChange={(e) => setServiceLogForm((p) => ({ ...p, mes_activ_changeover_id: e.target.value }))} />
                      </div>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <button type="submit" className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-sm font-medium transition">
                        {editingServiceLogId ? "Zapisz zmiany" : "Dodaj log"}
                      </button>
                      <button type="button" onClick={resetServiceLogForm} className="px-4 py-2 rounded-lg bg-slate-600 hover:bg-slate-500 text-sm font-medium transition">
                        Anuluj
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
                  <UserFilter
                    value={serviceLogsUserFilter}
                    users={allUsers}
                    onChange={(value) => { setServiceLogsUserFilter(value); setServiceLogsPage(1); }}
                  />
                  <div className="text-sm text-slate-400">
                    {filteredServiceLogs.length} rekordów
                    {serviceLogsUserFilter && ` z ${serviceLogs.length}`}
                  </div>
                </div>
                <DataTable
                  rows={serviceLogsPageData.rows}
                  getRowKey={(row) => row.id}
                  columns={[
                    { key: "id", header: "ID" },
                    { key: "operator", header: "Operator" },
                    { key: "created_at", header: "Data" },
                    { key: "status_service", header: "Status serwis" },
                    { key: "mould_number", header: "Nr formy" },
                    { key: "mes_activ_service_id", header: "Zlecenie serwisowe ID" },
                    { key: "status_changeover", header: "Status przezbrojenia" },
                    { key: "mes_activ_changeover_id", header: "Przezbrojenie ID" },
                    ...(canEdit ? [{
                      key: "_actions",
                      header: "Akcje",
                      render: (row) => (
                        <div className="flex gap-2 justify-center">
                          <button onClick={() => handleEditServiceLog(row)} className="text-blue-400 hover:text-blue-300" title="Edytuj">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteServiceLog(row.id)} className="text-red-400 hover:text-red-300" title="Usuń">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ),
                    }] : []),
                  ]}
                />
                <PaginationControls pageData={serviceLogsPageData} onPageChange={setServiceLogsPage} />
              </section>
            )}

            {/* ===== MES session logs tab ===== */}
            {activeTab === "session_logs" && !logsLoading && (
              <section>
                <h2 className="text-lg font-bold mb-4">Logi sesji MES</h2>
                <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
                  <UserFilter
                    value={sessionLogsUserFilter}
                    users={allUsers}
                    onChange={(value) => { setSessionLogsUserFilter(value); setSessionLogsPage(1); }}
                  />
                  <div className="text-sm text-slate-400">
                    {filteredSessionLogs.length} rekordów
                    {sessionLogsUserFilter && ` z ${sessionLogs.length}`}
                  </div>
                </div>
                <DataTable
                  rows={sessionLogsPageData.rows}
                  getRowKey={(row) => row.id}
                  columns={[
                    { key: "id", header: "ID" },
                    { key: "user_id", header: "User ID" },
                    { key: "username", header: "Użytkownik" },
                    { key: "action", header: "Akcja", render: (row) => row.action === "login" ? "Logowanie" : "Wylogowanie" },
                    { key: "created_at", header: "Data" },
                  ]}
                />
                <PaginationControls pageData={sessionLogsPageData} onPageChange={setSessionLogsPage} />
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
