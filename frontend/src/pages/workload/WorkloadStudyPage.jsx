import React, { useState, useEffect, useCallback } from "react";
import API from "../../api";
import { toast } from "react-toastify";
import { Plus, Save, X, Calendar, Edit3 } from "lucide-react";

const A_COLUMNS = Array.from({ length: 31 }, (_, i) => `a${String(i + 1).padStart(2, "0")}`);

const computeNonZeroAvg = (row) => {
  const nums = [];
  for (const col of A_COLUMNS) {
    const raw = row?.[col];
    if (raw !== undefined && raw !== null && String(raw).trim() !== "" && String(raw).trim() !== "-") {
      const num = Number(raw);
      if (!Number.isNaN(num) && num !== 0) {
        nums.push(num);
      }
    }
  }
  if (nums.length === 0) return 0;
  return Number((nums.reduce((acc, v) => acc + v, 0) / nums.length).toFixed(2));
};

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
  }).replace(/ /g, "-");
};

const WorkloadStudyPage = ({ studyType, title }) => {
  const [entryList, setEntryList] = useState([]);
  const [nextEntryNo, setNextEntryNo] = useState(1);
  const [loadingList, setLoadingList] = useState(false);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [entryNo, setEntryNo] = useState("");
  const [entryDate, setEntryDate] = useState("");
  const [showAllEmployees, setShowAllEmployees] = useState(false);
  const [rows, setRows] = useState([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchEntryList = useCallback(async () => {
    try {
      setLoadingList(true);
      const res = await API.get(`/workload-study/${studyType}`);
      if (res.data?.success) {
        setEntryList(res.data.data || []);
        setNextEntryNo(res.data.nextEntryNo || 1);
      }
    } catch (err) {
      console.error("Failed to fetch study entries:", err);
      toast.error(err.response?.data?.message || "Failed to load study entries");
    } finally {
      setLoadingList(false);
    }
  }, [studyType]);

  useEffect(() => {
    setShowModal(false);
    setRows([]);
    fetchEntryList();
  }, [fetchEntryList]);

  const fetchModalEmployees = useCallback(
    async (targetEntryNo, targetDate, includeAll) => {
      if (!targetDate) {
        setRows([]);
        return;
      }
      try {
        setLoadingRows(true);
        const res = await API.get(`/workload-study/${studyType}/details`, {
          params: {
            entryNo: targetEntryNo,
            entryDate: targetDate,
            showAll: includeAll,
          },
        });
        if (res.data?.success) {
          setRows(res.data.data || []);
        }
      } catch (err) {
        console.error("Failed to load study employees:", err);
        toast.error(err.response?.data?.message || "Failed to load employees");
      } finally {
        setLoadingRows(false);
      }
    },
    [studyType]
  );

  const handleOpenNewEntry = () => {
    setIsEditing(false);
    setEntryNo(nextEntryNo);
    setEntryDate("");
    setShowAllEmployees(false);
    setRows([]);
    setShowModal(true);
  };

  const handleOpenExistingEntry = (item) => {
    setIsEditing(true);
    setEntryNo(item.entryNo);
    setEntryDate(item.entryDate);
    setShowAllEmployees(false);
    setShowModal(true);
    fetchModalEmployees(item.entryNo, item.entryDate, false);
  };

  const handleDateChange = (newDate) => {
    setEntryDate(newDate);
    if (newDate) {
      fetchModalEmployees(isEditing ? entryNo : "", newDate, showAllEmployees);
    } else {
      setRows([]);
    }
  };

  const handleToggleShowAll = (checked) => {
    setShowAllEmployees(checked);
    if (entryDate) {
      fetchModalEmployees(isEditing ? entryNo : "", entryDate, checked);
    }
  };

  const handleCellChange = (employeeId, colKey, value) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.employeeId !== employeeId) return r;
        const updated = { ...r, [colKey]: value };
        updated.avg = computeNonZeroAvg(updated);
        return updated;
      })
    );
  };

  const handleSave = async () => {
    if (!entryNo || !entryDate) {
      return toast.warning("Please select an Entry Date");
    }
    if (rows.length === 0) {
      return toast.warning("No employees to save");
    }

    try {
      setSaving(true);
      const res = await API.post(`/workload-study/${studyType}/save`, {
        entryNo: Number(entryNo),
        entryDate,
        entries: rows,
      });
      if (res.data?.success) {
        toast.success(res.data.message || "Study entry saved successfully");
        setShowModal(false);
        fetchEntryList();
      }
    } catch (err) {
      console.error("Failed to save study entry:", err);
      toast.error(err.response?.data?.message || "Failed to save study entry");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-800 rounded-2xl shadow-lg p-6 text-white flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Study - {title}</h1>
          <p className="text-blue-100 text-sm mt-1">
            HR2 Workload Study Entries ({title})
          </p>
        </div>
        <button
          onClick={handleOpenNewEntry}
          className="flex items-center gap-2 px-4 py-2.5 bg-white text-blue-900 hover:bg-blue-50 rounded-xl text-sm font-bold shadow transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Entry
        </button>
      </div>

      {/* Existing Entries List (Entry No & Entry Date) */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-blue-700 text-white text-xs uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3 border-r border-blue-600 w-40">Entryno</th>
                <th className="px-5 py-3 border-r border-blue-600">EntryDate</th>
                <th className="px-5 py-3 text-right w-36">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingList ? (
                <tr>
                  <td colSpan={3} className="px-5 py-8 text-center text-slate-400">
                    Loading entries...
                  </td>
                </tr>
              ) : entryList.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-8 text-center text-slate-400">
                    No study entries found yet. Click <strong>New Entry</strong> to add one.
                  </td>
                </tr>
              ) : (
                entryList.map((item) => (
                  <tr
                    key={item.entryNo}
                    onClick={() => handleOpenExistingEntry(item)}
                    className="hover:bg-blue-50/50 cursor-pointer transition"
                  >
                    <td className="px-5 py-2.5 font-semibold text-slate-800 border-r border-slate-100">
                      {item.entryNo}
                    </td>
                    <td className="px-5 py-2.5 text-slate-700 border-r border-slate-100">
                      {formatDisplayDate(item.entryDate)}
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenExistingEntry(item);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New / Edit Entry Pop-up Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-blue-800 to-indigo-700 px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Study Report - {title}</h2>
                <p className="text-xs text-blue-100">
                  To Add / Modify {title} Study Details
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 hover:bg-white/15 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Controls: Entry No & Entry Date */}
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-5">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Entry No
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={entryNo}
                    className="w-24 px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-lg text-sm font-bold text-slate-800 text-center"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-700" />
                    Entry Date
                  </label>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllEmployees}
                  onChange={(e) => handleToggleShowAll(e.target.checked)}
                  className="accent-blue-700 w-3.5 h-3.5"
                />
                Show all workload employees
              </label>
            </div>

            {/* Modal Table */}
            <div className="flex-1 overflow-auto p-4">
              {!entryDate ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  Select an <strong>Entry Date</strong> above to load {title} employees.
                </div>
              ) : loadingRows ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  Loading employees...
                </div>
              ) : rows.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  No enrolled workload employees matched <strong>{title}</strong>. Check{" "}
                  <strong>Show all workload employees</strong> if needed.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse border border-slate-300">
                  <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 border border-slate-300 whitespace-nowrap">Ticket No</th>
                      <th className="px-3 py-2.5 border border-slate-300 whitespace-nowrap min-w-[180px]">Emp Name</th>
                      <th className="px-3 py-2.5 border border-slate-300 text-center whitespace-nowrap">H/O</th>
                      <th className="px-3 py-2.5 border border-slate-300 text-right whitespace-nowrap bg-blue-50 text-blue-900">AVG</th>
                      {A_COLUMNS.map((col) => (
                        <th
                          key={col}
                          className="px-2 py-2.5 border border-slate-300 text-center uppercase min-w-[72px]"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.employeeId} className="hover:bg-blue-50/40">
                        <td className="px-3 py-1.5 border border-slate-200 font-medium text-slate-800 whitespace-nowrap">
                          {row.ticketNo}
                        </td>
                        <td className="px-3 py-1.5 border border-slate-200 font-medium text-slate-900 whitespace-nowrap">
                          {row.empName}
                        </td>
                        <td className="px-3 py-1.5 border border-slate-200 text-center font-bold text-slate-700">
                          {row.ho}
                        </td>
                        <td className="px-3 py-1.5 border border-slate-200 text-right font-mono font-bold text-blue-900 bg-blue-50/40 whitespace-nowrap">
                          {Number(row.avg ?? computeNonZeroAvg(row)).toFixed(2)}
                        </td>
                        {A_COLUMNS.map((col) => (
                          <td key={col} className="p-1 border border-slate-200">
                            <input
                              type="text"
                              value={row[col] ?? "0"}
                              onChange={(e) =>
                                handleCellChange(row.employeeId, col, e.target.value)
                              }
                              className="w-full px-2 py-1 text-xs text-center border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/30 rounded focus:outline-none"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !entryDate || rows.length === 0}
                className="flex items-center gap-2 px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex items-center gap-2 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-sm font-semibold transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkloadStudyPage;
