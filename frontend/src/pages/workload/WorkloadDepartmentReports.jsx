import React, { useState, useEffect, useMemo } from "react";
import API from "../../api";
import { toast } from "react-toastify";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import {
  FileSpreadsheet,
  FileText,
  Search,
  RotateCcw,
  Calendar,
  Building2,
  ClipboardList,
} from "lucide-react";

const WORKLOAD_REPORT_TYPES = [
  "WorkLoad New Join (Hostel) 100%",
  "WorkLoad New Join (Hostel)",
  "WorkLoad Revised (Hostel)",
  "WorkLoad New Join (Outsider) 100%",
  "WorkLoad New Join (Outsider)",
  "WorkLoad Revised (Outsider)",
  "WorkLoad New Join (Hostel-Staff) 100%",
  "WorkLoad New Join (Hostel-Staff)",
  "WorkLoad Revised (Hostel-Staff)",
  "WorkLoad New Join (Outsider-Staff) 100%",
  "WorkLoad New Join (Outsider-Staff)",
  "WorkLoad Revised (Outsider-Staff)",
  "WorkLoad Employee List",
];

const STUDY_REPORT_TYPES = [
  "Preparatory Study Report Monthly Abstract",
  "Preparatory Training Study Report Monthly Abstract",
  "Sider Study Report Monthly Abstract",
  "Sider Training Study Report Monthly Abstract",
  "Auto Study Report Monthly Abstract",
  "Auto Training Study Report Monthly Abstract",
  "Doffer Study Report Monthly Abstract",
  "Doffer Training Study Report Monthly Abstract",
];

const getTodayDateStr = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const formatMonthYear = (dateStr) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" }).replace(" ", "-");
};

const WorkloadDepartmentReports = () => {
  const [reportCategory, setReportCategory] = useState("Workload");
  const [toDate, setToDate] = useState(getTodayDateStr());
  const [reportType, setReportType] = useState(WORKLOAD_REPORT_TYPES[0]);
  const [selectAllDepts, setSelectAllDepts] = useState(false);
  const [selectedDeptIds, setSelectedDeptIds] = useState([]);
  const [deptSearch, setDeptSearch] = useState("");
  const [departments, setDepartments] = useState([]);

  const [loading, setLoading] = useState(false);
  const [reportRows, setReportRows] = useState([]);
  const [isRevisedReport, setIsRevisedReport] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [generatedMeta, setGeneratedMeta] = useState(null);

  useEffect(() => {
    const fetchDepartments = async () => {
      try {
        const storedCompanyId = Number(localStorage.getItem("companyId"));
        const params = { limit: 1000 };
        if (storedCompanyId > 0) {
          params.companyId = storedCompanyId;
        }
        const res = await API.get("/departments", { params });
        const list = res.data?.data || (Array.isArray(res.data) ? res.data : []);
        setDepartments(Array.isArray(list) ? list : []);
      } catch (err) {
        console.error("Failed to fetch departments:", err);
        toast.error("Failed to load departments");
      }
    };
    fetchDepartments();
  }, []);

  const formatFullMonthYear = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" }).replace(" ", "-");
  };

  const activeReportOptions = reportCategory === "Workload" ? WORKLOAD_REPORT_TYPES : STUDY_REPORT_TYPES;

  const reportTitle = useMemo(() => {
    const activeCat = generatedMeta?.reportCategory || reportCategory;
    const activeType = generatedMeta?.reportType || reportType;
    const activeDate = generatedMeta?.toDate || toDate;
    if (activeCat === "Study Reports") {
      const shortLabel = activeType
        .replace(/ Study Report Monthly Abstract$/i, "")
        .trim();
      return `Abstract - Study Report ${shortLabel} For the Month of - ${formatFullMonthYear(activeDate)}`;
    }
    return `${activeType} - ${formatMonthYear(activeDate)}`;
  }, [generatedMeta, reportCategory, reportType, toDate]);

  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        (d.departmentname || "").toLowerCase().includes(q) ||
        (d.acronym || "").toLowerCase().includes(q)
    );
  }, [departments, deptSearch]);

  const toggleDept = (deptId) => {
    setSelectedDeptIds((prev) => {
      const exists = prev.includes(deptId);
      const next = exists ? prev.filter((id) => id !== deptId) : [...prev, deptId];
      setSelectAllDepts(departments.length > 0 && next.length === departments.length);
      return next;
    });
  };

  const handleToggleSelectAll = (checked) => {
    setSelectAllDepts(checked);
    setSelectedDeptIds(checked ? departments.map((d) => d.id) : []);
  };

  const handleGenerate = async () => {
    if (!toDate) {
      return toast.warning("Please select To Date");
    }
    if (!selectAllDepts && selectedDeptIds.length === 0) {
      return toast.warning("Please select at least one Department or check Select All");
    }

    try {
      setLoading(true);
      const deptParam = selectAllDepts ? "all" : selectedDeptIds.join(",");
      const endpoint =
        reportCategory === "Workload"
          ? "/workload-entries/report"
          : "/workload-study/report/monthly-abstract";

      const res = await API.get(endpoint, {
        params: {
          toDate,
          reportType,
          departmentId: deptParam,
        },
      });

      if (res.data?.success) {
        setReportRows(res.data.data || []);
        setIsRevisedReport(reportCategory === "Workload" && Boolean(res.data.isRevised));
        setGeneratedMeta({ reportCategory, reportType, toDate });
        setHasSearched(true);
        if ((res.data.data || []).length === 0) {
          toast.info("No matching entries found for the selected filters.");
        }
      }
    } catch (err) {
      console.error("Error generating report:", err);
      toast.error(err.response?.data?.message || "Failed to generate report");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setToDate(getTodayDateStr());
    setReportType(
      reportCategory === "Workload" ? WORKLOAD_REPORT_TYPES[0] : STUDY_REPORT_TYPES[0]
    );
    setSelectAllDepts(false);
    setSelectedDeptIds([]);
    setDeptSearch("");
    setReportRows([]);
    setHasSearched(false);
    setGeneratedMeta(null);
  };

  const buildAndSavePDF = (rowsToExport, activeCat, titleToUse, revisedFlag) => {
    if (!rowsToExport || rowsToExport.length === 0) {
      toast.warning("No report rows to export");
      return;
    }

    if (activeCat === "Study Reports") {
      const doc = new jsPDF({ orientation: "portrait" });
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text("KAYAAR EXPORTS (P) LTD", doc.internal.pageSize.getWidth() / 2, 14, { align: "center" });
      doc.setFontSize(10.5);
      doc.text(titleToUse, doc.internal.pageSize.getWidth() / 2, 21, { align: "center" });

      const body = [];
      let lastGroup = null;
      let lastDept = null;
      for (const r of rowsToExport) {
        if (r.groupType !== lastGroup) {
          body.push([{ content: r.groupType, colSpan: 4, styles: { fontStyle: "bold", fillColor: [241, 245, 249] } }]);
          lastGroup = r.groupType;
          lastDept = null;
        }
        if (r.deptName !== lastDept) {
          body.push([{ content: r.deptName, colSpan: 4, styles: { fontStyle: "bold", fillColor: [248, 250, 252] } }]);
          lastDept = r.deptName;
        }
        body.push([r.slNo, r.ticketNo, r.empName, Number(r.avg || 0).toFixed(2)]);
      }

      autoTable(doc, {
        startY: 26,
        head: [["SL No", "Tkt. No", "Emp Name", "AVG"]],
        body,
        theme: "grid",
        styles: { fontSize: 9, cellPadding: 2.2, lineWidth: 0.2, lineColor: [180, 190, 205] },
        headStyles: {
          fillColor: [30, 58, 138],
          textColor: 255,
          fontStyle: "bold",
          lineWidth: 0.3,
          lineColor: [255, 255, 255],
        },
        columnStyles: { 3: { halign: "right" } },
      });

      const pageCount = doc.internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        doc.text(`Total Page No.: ${pageCount}  |  Page ${i}`, 14, doc.internal.pageSize.getHeight() - 8);
      }

      doc.save(`${titleToUse.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`);
      return;
    }

    const doc = new jsPDF({ orientation: revisedFlag ? "landscape" : "portrait" });
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("KAYAAR EXPORTS (P) LTD", doc.internal.pageSize.getWidth() / 2, 13, { align: "center" });
    doc.setFontSize(11);
    doc.text(titleToUse, doc.internal.pageSize.getWidth() / 2, 20, { align: "center" });

    const headers = revisedFlag
      ? [["Sl.No", "Tkt.No", "Emp.Name", "Dept", "doj", "Experience", "Existing WL", "Existing Salary", "Revised WL", "Revised Salary"]]
      : [["Sl.No", "Tkt.No", "Emp.Name", "Dept", "doj", "Experience", "Present WL", "Salary Rs"]];

    const body = rowsToExport.map((r) =>
      revisedFlag
        ? [
            r.slNo,
            r.ticketNo,
            r.empName,
            r.dept,
            r.doj,
            r.experience,
            r.existingWL,
            Number(r.existingSalary || 0).toFixed(2),
            r.revisedWL,
            Number(r.revisedSalary || 0).toFixed(2),
          ]
        : [
            r.slNo,
            r.ticketNo,
            r.empName,
            r.dept,
            r.doj,
            r.experience,
            r.presentWL,
            Number(r.salary || 0).toFixed(2),
          ]
    );

    autoTable(doc, {
      startY: 25,
      head: headers,
      body,
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 2.2, lineWidth: 0.2, lineColor: [180, 190, 205] },
      headStyles: {
        fillColor: [30, 58, 138],
        textColor: 255,
        fontStyle: "bold",
        lineWidth: 0.3,
        lineColor: [255, 255, 255],
      },
      columnStyles: revisedFlag
        ? { 7: { halign: "right" }, 9: { halign: "right" } }
        : { 7: { halign: "right" } },
    });

    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text(`Total Page No.: ${pageCount}  |  Page ${i}`, 14, doc.internal.pageSize.getHeight() - 8);
    }

    doc.save(`${titleToUse.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`);
  };

  const handleExportPDF = () => {
    const activeCat = generatedMeta?.reportCategory || reportCategory;
    buildAndSavePDF(reportRows, activeCat, reportTitle, isRevisedReport);
  };

  const handleDirectDownloadPDF = async () => {
    if (!toDate) {
      return toast.warning("Please select To Date");
    }
    if (!selectAllDepts && selectedDeptIds.length === 0) {
      return toast.warning("Please select at least one Department or check Select All");
    }

    try {
      setLoading(true);
      const deptParam = selectAllDepts ? "all" : selectedDeptIds.join(",");
      const endpoint =
        reportCategory === "Workload"
          ? "/workload-entries/report"
          : "/workload-study/report/monthly-abstract";

      const res = await API.get(endpoint, {
        params: {
          toDate,
          reportType,
          departmentId: deptParam,
        },
      });

      if (res.data?.success) {
        const fetchedRows = res.data.data || [];
        const revised = reportCategory === "Workload" && Boolean(res.data.isRevised);
        setReportRows(fetchedRows);
        setIsRevisedReport(revised);
        setGeneratedMeta({ reportCategory, reportType, toDate });
        setHasSearched(true);

        const titleToUse =
          reportCategory === "Study Reports"
            ? `Abstract - Study Report ${reportType.replace(/ Study Report Monthly Abstract$/i, "").trim()} For the Month of - ${formatFullMonthYear(toDate)}`
            : `${reportType} - ${formatMonthYear(toDate)}`;

        buildAndSavePDF(fetchedRows, reportCategory, titleToUse, revised);
      }
    } catch (err) {
      console.error("Error downloading PDF:", err);
      toast.error(err.response?.data?.message || "Failed to download PDF");
    } finally {
      setLoading(false);
    }
  };

  const handleExportExcel = () => {
    if (reportRows.length === 0) {
      return toast.warning("No report rows to export");
    }

    const activeCat = generatedMeta?.reportCategory || reportCategory;
    const sheetRows =
      activeCat === "Study Reports"
        ? reportRows.map((r) => ({
            "SL No": r.slNo,
            Category: r.groupType,
            Department: r.deptName,
            "Tkt. No": r.ticketNo,
            "Emp Name": r.empName,
            AVG: Number(r.avg || 0).toFixed(2),
          }))
        : reportRows.map((r) =>
      isRevisedReport
        ? {
            "Sl.No": r.slNo,
            "Tkt.No": r.ticketNo,
            "Emp.Name": r.empName,
            Dept: r.dept,
            doj: r.doj,
            Experience: r.experience,
            "Existing WL": r.existingWL,
            "Existing Salary": Number(r.existingSalary || 0).toFixed(2),
            "Revised WL": r.revisedWL,
            "Revised Salary": Number(r.revisedSalary || 0).toFixed(2),
          }
        : {
            "Sl.No": r.slNo,
            "Tkt.No": r.ticketNo,
            "Emp.Name": r.empName,
            Dept: r.dept,
            doj: r.doj,
            Experience: r.experience,
            "Present WL": r.presentWL,
            "Salary Rs": Number(r.salary || 0).toFixed(2),
          }
    );

    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Workload Report");
    XLSX.writeFile(wb, `${reportTitle.replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx`);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-800 rounded-2xl shadow-lg p-6 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-blue-200" />
            Department Reports
          </h1>
          <p className="text-blue-100 text-sm mt-1">
            HR2 Workload Module — Generate Workload &amp; Study Reports
          </p>
        </div>
        {reportRows.length > 0 && (
          <div className="flex items-center gap-2.5">
            <button
              onClick={handleExportExcel}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow transition cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel
            </button>
          </div>
        )}
      </div>

      {/* Filter Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left Panel: Only Workload & Study Reports */}
          <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 pb-4 md:pb-0 md:pr-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Report Category
            </p>
            <div className="space-y-2.5">
              {["Workload", "Study Reports"].map((cat) => (
                <label
                  key={cat}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer transition ${
                    reportCategory === cat
                      ? "bg-blue-50 border-blue-500 text-blue-900 font-semibold"
                      : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <input
                    type="radio"
                    name="reportCategory"
                    value={cat}
                    checked={reportCategory === cat}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setReportCategory(nextCat);
                      setReportType(
                        nextCat === "Workload" ? WORKLOAD_REPORT_TYPES[0] : STUDY_REPORT_TYPES[0]
                      );
                      setReportRows([]);
                      setHasSearched(false);
                      setGeneratedMeta(null);
                    }}
                    className="accent-blue-700 w-4 h-4"
                  />
                  <span className="text-sm">{cat}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Right Panel: Filters */}
          <div className="md:col-span-9 space-y-5">
            {/* To Date Only */}
            <div className="flex flex-wrap items-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Calendar className="w-4 h-4 text-blue-700" />
                <label htmlFor="wl-to-date">To</label>
              </div>
              <input
                id="wl-to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Report Type & Department Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Select Report
                </label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {activeReportOptions.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-500" />
                        Departments ({selectedDeptIds.length} selected)
                      </label>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectAllDepts}
                          onChange={(e) => handleToggleSelectAll(e.target.checked)}
                          className="accent-blue-700 w-3.5 h-3.5"
                        />
                        Select All
                      </label>
                    </div>
                    <div className="border border-slate-300 rounded-lg bg-white overflow-hidden">
                      <input
                        type="text"
                        placeholder="Search departments..."
                        value={deptSearch}
                        onChange={(e) => setDeptSearch(e.target.value)}
                        className="w-full px-3 py-2 text-xs border-b border-slate-200 focus:outline-none focus:bg-blue-50/30"
                      />
                      <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                        {filteredDepartments.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-slate-400 text-center">
                            No departments found
                          </div>
                        ) : (
                          filteredDepartments.map((d) => {
                            const checked = selectedDeptIds.includes(d.id);
                            return (
                              <label
                                key={d.id}
                                className={`flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer transition ${
                                  checked ? "bg-blue-50 text-blue-900 font-semibold" : "hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDept(d.id)}
                                  className="accent-blue-700 w-3.5 h-3.5"
                                />
                                <span className="truncate">
                                  {d.departmentname} {d.acronym ? `(${d.acronym})` : ""}
                                </span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    onClick={handleGenerate}
                    disabled={loading}
                    className="flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-lg text-sm font-semibold shadow-sm transition cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    {loading ? "Loading..." : "OK / View Report"}
                  </button>
                  <button
                    onClick={handleDirectDownloadPDF}
                    disabled={loading}
                    type="button"
                    className="flex items-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold shadow-sm transition cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    Download PDF
                  </button>
                  <button
                    onClick={handleReset}
                    type="button"
                    className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold transition cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reset
                  </button>
                </div>
          </div>
        </div>
      </div>

      {/* Report Preview Table */}
      {hasSearched && (generatedMeta?.reportCategory || reportCategory) === "Study Reports" && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                KAYAAR EXPORTS (P) LTD
              </p>
              <h2 className="text-base font-bold text-slate-800">{reportTitle}</h2>
            </div>
            <span className="text-xs font-semibold bg-blue-100 text-blue-800 px-3 py-1 rounded-full self-start sm:self-center">
              {reportRows.length} Record{reportRows.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-blue-900 text-white text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 border-r border-blue-800 w-24">SL No</th>
                  <th className="px-4 py-3 border-r border-blue-800 w-36">Tkt. No</th>
                  <th className="px-4 py-3 border-r border-blue-800">Emp Name</th>
                  <th className="px-4 py-3 text-right w-36">AVG</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reportRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      No study entries found for this month and selection.
                    </td>
                  </tr>
                ) : (
                  (() => {
                    const rendered = [];
                    let lastGroup = null;
                    let lastDept = null;
                    for (const r of reportRows) {
                      if (r.groupType !== lastGroup) {
                        rendered.push(
                          <tr key={`grp-${r.groupType}`} className="bg-slate-200/80">
                            <td colSpan={4} className="px-4 py-2 font-extrabold text-slate-900 text-xs uppercase tracking-wider">
                              {r.groupType}
                            </td>
                          </tr>
                        );
                        lastGroup = r.groupType;
                        lastDept = null;
                      }
                      if (r.deptName !== lastDept) {
                        rendered.push(
                          <tr key={`dept-${r.groupType}-${r.deptName}`} className="bg-slate-100">
                            <td colSpan={4} className="px-4 py-1.5 font-bold text-blue-900 text-xs uppercase">
                              {r.deptName}
                            </td>
                          </tr>
                        );
                        lastDept = r.deptName;
                      }
                      rendered.push(
                        <tr key={r.employeeId} className="hover:bg-blue-50/40">
                          <td className="px-4 py-2 text-slate-700">{r.slNo}</td>
                          <td className="px-4 py-2 font-medium text-slate-800">{r.ticketNo}</td>
                          <td className="px-4 py-2 font-medium text-slate-900">{r.empName}</td>
                          <td className="px-4 py-2 text-right font-mono font-semibold text-slate-900">
                            {Number(r.avg || 0).toFixed(2)}
                          </td>
                        </tr>
                      );
                    }
                    return rendered;
                  })()
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {hasSearched && (generatedMeta?.reportCategory || reportCategory) === "Workload" && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-800">{reportTitle}</h2>
            <span className="text-xs font-semibold bg-blue-100 text-blue-800 px-3 py-1 rounded-full">
              {reportRows.length} Record{reportRows.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-blue-900 text-white text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 border-r border-blue-800">Sl.No</th>
                  <th className="px-4 py-3 border-r border-blue-800">Tkt.No</th>
                  <th className="px-4 py-3 border-r border-blue-800">Emp.Name</th>
                  <th className="px-4 py-3 border-r border-blue-800">Dept</th>
                  <th className="px-4 py-3 border-r border-blue-800">doj</th>
                  <th className="px-4 py-3 border-r border-blue-800">Experience</th>
                  {isRevisedReport ? (
                    <>
                      <th className="px-4 py-3 border-r border-blue-800">Existing WL</th>
                      <th className="px-4 py-3 border-r border-blue-800 text-right">Existing Salary</th>
                      <th className="px-4 py-3 border-r border-blue-800">Revised WL</th>
                      <th className="px-4 py-3 text-right">Revised Salary</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3 border-r border-blue-800">Present WL</th>
                      <th className="px-4 py-3 text-right">Salary Rs</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reportRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isRevisedReport ? 10 : 8}
                      className="px-4 py-10 text-center text-slate-400"
                    >
                      No matching workload entries found for this date and report type.
                    </td>
                  </tr>
                ) : (
                  reportRows.map((r) => (
                    <tr key={r.employeeId} className="hover:bg-blue-50/40">
                      <td className="px-4 py-2.5 text-slate-600">{r.slNo}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{r.ticketNo}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.empName}</td>
                      <td className="px-4 py-2.5 text-slate-700">{r.dept}</td>
                      <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{r.doj}</td>
                      <td className="px-4 py-2.5 text-slate-700">{r.experience}</td>
                      {isRevisedReport ? (
                        <>
                          <td className="px-4 py-2.5 text-slate-700">{r.existingWL}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                            {Number(r.existingSalary || 0).toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-blue-900">{r.revisedWL}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-blue-900">
                            {Number(r.revisedSalary || 0).toFixed(2)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-2.5 font-semibold text-slate-800">{r.presentWL}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                            {Number(r.salary || 0).toFixed(2)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkloadDepartmentReports;
