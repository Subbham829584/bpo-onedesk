"use client";

import React, { useState } from "react";
import {
  UserCircle2,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Clock,
  Award,
  Save,
  CheckCircle2,
  BadgeCheck,
} from "lucide-react";
import { AgentRole } from "@/lib/types";
import { AuthUser } from "./AuthScreen";

interface ProfileViewProps {
  user: AuthUser;
  onUpdateUser: (updated: AuthUser) => void;
}

export function ProfileView({ user, onUpdateUser }: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.fullName || "");
  const [role, setRole] = useState<AgentRole>(user.role || "process");
  const [employeeId, setEmployeeId] = useState(user.employeeId || "EMP-1042");
  const [department, setDepartment] = useState(
    user.department || "Customer Experience & Process Ops"
  );
  const [shift, setShift] = useState(
    user.shift || "Morning (09:00 AM – 06:00 PM IST)"
  );
  const [phone, setPhone] = useState(user.phone || "");
  const [location, setLocation] = useState(user.location || "India");
  const [skills, setSkills] = useState(
    user.skills || "Omnichannel Support, SOP Compliance, SLA Triage, Shift Handover"
  );
  const [bio, setBio] = useState(
    user.bio || "Focused on First Contact Resolution (FCR), clean documentation, and high CSAT."
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const initials = (fullName || user.email || "AG")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);

    try {
      const res = await fetch("/api/auth/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_profile",
          email: user.email,
          fullName: fullName.trim() || user.email.split("@")[0],
          role,
          employeeId,
          department,
          shift,
          phone,
          location,
          skills,
          bio,
        }),
      });
      const json = (await res.json()) as { user?: Omit<AuthUser, "mode"> };
      if (res.ok && json.user) {
        onUpdateUser({
          ...json.user,
          role: (json.user.role as AgentRole) || role,
          mode: user.mode,
        });
        setSavedBanner(true);
        setTimeout(() => setSavedBanner(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Profile Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white shadow-lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500 text-2xl font-extrabold text-white shadow-md">
              {initials}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">{fullName || user.fullName}</h1>
                <BadgeCheck className="h-5 w-5 text-emerald-400" />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-indigo-200">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" /> {user.email}
                </span>
                <span>·</span>
                <span className="font-mono font-semibold text-emerald-300">{employeeId}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white/10 px-4 py-2 text-xs backdrop-blur-sm">
            <div className="text-[10px] uppercase tracking-wider text-indigo-200">
              Assigned Shift
            </div>
            <div className="font-semibold text-white">{shift}</div>
          </div>
        </div>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          Profile saved! Your Dashboard greeting and workspace role have been updated.
        </div>
      )}

      {/* Profile Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <UserCircle2 className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Agent Profile & Shift Details</h2>
            <p className="text-xs text-slate-500">
              Customize your BPO OneDesk identity, role, and shift preferences
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-slate-700">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Primary Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AgentRole)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-indigo-500 focus:bg-white"
            >
              <option value="cx">CX Agent (Voice & Non-Voice)</option>
              <option value="tech">Technical Support L1/L2</option>
              <option value="process">Process Associate</option>
              <option value="tl">Team Leader</option>
            </select>
          </div>

          <div>
            <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Briefcase className="h-3.5 w-3.5 text-slate-400" /> Employee ID
            </label>
            <input
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Department / Process</label>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5 text-slate-400" /> Shift Timing
            </label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
            >
              <option value="Morning (09:00 AM – 06:00 PM IST)">Morning (09:00 AM – 06:00 PM IST)</option>
              <option value="Afternoon (02:00 PM – 11:00 PM IST)">Afternoon (02:00 PM – 11:00 PM IST)</option>
              <option value="Night (09:00 PM – 06:00 AM IST)">Night (09:00 PM – 06:00 AM IST)</option>
              <option value="UK / EMEA Shift (01:30 PM – 10:30 PM IST)">UK / EMEA Shift (01:30 PM – 10:30 PM IST)</option>
            </select>
          </div>

          <div>
            <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Phone className="h-3.5 w-3.5 text-slate-400" /> Work Phone
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
              <MapPin className="h-3.5 w-3.5 text-slate-400" /> Location / Hub
            </label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Gurugram, India"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Award className="h-3.5 w-3.5 text-slate-400" /> Skills & Languages
            </label>
            <input
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700">Bio / Shift Notes</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs outline-none focus:border-indigo-500 focus:bg-white"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving Profile..." : "Save Profile"}
          </button>
        </div>
      </form>
    </div>
  );
}
