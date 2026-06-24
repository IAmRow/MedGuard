import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  Search,
  X,
  Calendar,
  User,
  Stethoscope,
  Clock,
  Hash,
  CalendarDays,
  FileText,
  ChevronDown,
  Sparkles
} from "lucide-react";

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const PatientSearch = ({ onPatientSelect, selectedPatientId }) => {
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState("all");
  const [results, setResults] = useState([]);
  const [allPatients, setAllPatients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [dateRange, setDateRange] = useState({ start: "", end: "" });
  const [todayCount, setTodayCount] = useState(0);

  const debounceTimer = useRef(null);
  const searchInputRef = useRef(null);

  /* ================= FETCH PATIENTS ================= */
  useEffect(() => {
    fetchAllPatients();
  }, []);

  const fetchAllPatients = async () => {
    try {
      const res = await axios.get(`${API_URL}/patients?limit=500`);
      const patients = (res.data.patients || []).map((p) => ({
        ...p,
        visitCount: Array.isArray(p.visitHistory)
          ? p.visitHistory.length
          : 0
      }));

      setAllPatients(patients);

      const today = new Date().toDateString();
      const count = patients.filter((p) => {
        const d = new Date(p.createdAt || 0).toDateString();
        return d === today;
      }).length;

      setTodayCount(count);
    } catch (err) {
      console.error("Error fetching patients:", err);
    }
  };

  /* ================= SEARCH ================= */
  const performSearch = useCallback(() => {
    setLoading(true);

    const q = query.toLowerCase().trim();

    const filtered = allPatients.filter((patient) => {
      const createdDate = new Date(
        patient.createdAt || patient.created_at || 0
      );

      /* ---------- DATE SEARCH ---------- */
      if (searchType === "date") {
        if (!dateRange.start && !dateRange.end) return false;

        const start = dateRange.start ? new Date(dateRange.start) : null;
        const end = dateRange.end ? new Date(dateRange.end) : null;
        if (end) end.setHours(23, 59, 59, 999);

        let match =
          (!start || createdDate >= start) &&
          (!end || createdDate <= end);

        if (!match && Array.isArray(patient.visitHistory)) {
          match = patient.visitHistory.some((v) => {
            if (!v.date) return false;
            const visitDate = new Date(v.date);
            return (
              (!start || visitDate >= start) &&
              (!end || visitDate <= end)
            );
          });
        }

        return match;
      }

      if (!q) return false;

      const nameMatch = patient.name?.toLowerCase().includes(q);
      const idMatch =
        patient._id?.toLowerCase().includes(q) ||
        patient.id?.toLowerCase().includes(q);

      const genderMatch = patient.gender?.toLowerCase().includes(q);

      let visitMatch = false;

      if (Array.isArray(patient.visitHistory)) {
        visitMatch = patient.visitHistory.some((v) => {
          return (
            v.dx?.toLowerCase().includes(q) ||
            v.diagnosis?.toLowerCase().includes(q) ||
            v.complaints?.toLowerCase().includes(q) ||
            v.treatment?.toLowerCase().includes(q) ||
            v.followUpNotes?.toLowerCase().includes(q)
          );
        });
      }

      const notesMatch =
        patient.doctorNotes?.toLowerCase().includes(q);

      const ctMatch =
        patient.ctResults?.findings?.toLowerCase().includes(q) ||
        patient.ctResults?.impression?.toLowerCase().includes(q);

      const comorbidityMatch =
        Array.isArray(patient.comorbidities) &&
        patient.comorbidities.some((c) =>
          c.toLowerCase().includes(q)
        );

      switch (searchType) {
        case "name":
          return nameMatch;
        case "diagnosis":
          return visitMatch;
        case "id":
          return idMatch;
        default:
          return (
            nameMatch ||
            idMatch ||
            genderMatch ||
            visitMatch ||
            notesMatch ||
            ctMatch ||
            comorbidityMatch
          );
      }
    });

    /* ---------- SORT BY RELEVANCE ---------- */
    const sorted = filtered.sort((a, b) => {
      const score = (p) => {
        let s = 0;
        const name = p.name?.toLowerCase() || "";

        if (name === q) s += 100;
        else if (name.startsWith(q)) s += 60;
        else if (name.includes(q)) s += 30;

        if (Array.isArray(p.visitHistory)) {
          p.visitHistory.forEach((v) => {
            if (v.dx?.toLowerCase() === q) s += 80;
            else if (v.dx?.toLowerCase().includes(q)) s += 40;
          });
        }

        return s;
      };

      return score(b) - score(a);
    });

    setResults(sorted);
    setIsSearching(true);
    setLoading(false);
  }, [query, searchType, dateRange, allPatients]);

  /* ================= DEBOUNCE ================= */
  useEffect(() => {
    clearTimeout(debounceTimer.current);

    if (
      query.trim() ||
      (searchType === "date" &&
        (dateRange.start || dateRange.end))
    ) {
      debounceTimer.current = setTimeout(() => {
        performSearch();
      }, 300);
    } else {
      setResults([]);
      setIsSearching(false);
    }

    return () => clearTimeout(debounceTimer.current);
  }, [query, searchType, dateRange, performSearch]);

  /* ================= HELPERS ================= */
  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    return new Date(dateString).toLocaleDateString("en-GB");
  };

  const handleClear = () => {
    setQuery("");
    setDateRange({ start: "", end: "" });
    setResults([]);
    setIsSearching(false);
    searchInputRef.current?.focus();
  };

  /* ================= UI ================= */
  return (
    <div style={{ padding: 20, color: "white" }}>
      <h3>
        <CalendarDays size={16} /> Today: {todayCount}
      </h3>

      <div style={{ display: "flex", gap: 10 }}>
        <input
          ref={searchInputRef}
          type="text"
          placeholder="Search..."
          value={query}
          disabled={searchType === "date"}
          onChange={(e) => setQuery(e.target.value)}
        />

        <select
          value={searchType}
          onChange={(e) => setSearchType(e.target.value)}
        >
          <option value="all">All</option>
          <option value="name">Name</option>
          <option value="id">Patient ID</option>
          <option value="diagnosis">Diagnosis</option>
          <option value="date">Date</option>
        </select>

        {searchType === "date" && (
          <>
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) =>
                setDateRange({ ...dateRange, start: e.target.value })
              }
            />
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) =>
                setDateRange({ ...dateRange, end: e.target.value })
              }
            />
          </>
        )}

        <button onClick={handleClear}>
          <X size={14} />
        </button>
      </div>

      {loading && <p>Searching...</p>}

      <div style={{ marginTop: 20 }}>
        {(isSearching ? results : allPatients).map((p) => {
          const id = p._id || p.id;
          return (
            <div
              key={id}
              onClick={() => onPatientSelect(p)}
              style={{
                padding: 10,
                border:
                  selectedPatientId === id
                    ? "2px solid purple"
                    : "1px solid gray",
                marginBottom: 10,
                cursor: "pointer"
              }}
            >
              <strong>{p.name || "Unnamed"}</strong>
              <div>
                <User size={12} /> {p.gender || "Unknown"} |{" "}
                <Clock size={12} /> {p.ageValue || "?"} years
              </div>
              <div>
                <FileText size={12} /> {p.visitCount} visits
              </div>
              <div>
                <Calendar size={12} /> Created:{" "}
                {formatDate(p.createdAt)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PatientSearch;
