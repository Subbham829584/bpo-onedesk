import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase";

const USERS_PATH = path.join(process.cwd(), "data", "users.json");

interface LocalUser {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: string;
  employeeId?: string;
  department?: string;
  shift?: string;
  phone?: string;
  location?: string;
  skills?: string;
  bio?: string;
}

function hashPwd(pwd: string): string {
  return crypto.createHash("sha256").update(pwd).digest("hex");
}

function readLocalUsers(): LocalUser[] {
  try {
    if (!fs.existsSync(USERS_PATH)) return [];
    return JSON.parse(fs.readFileSync(USERS_PATH, "utf-8")) as LocalUser[];
  } catch {
    return [];
  }
}

function writeLocalUsers(users: LocalUser[]) {
  const dir = path.dirname(USERS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(USERS_PATH, JSON.stringify(users, null, 2), "utf-8");
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "signup" | "signin" | "update_profile";
      email: string;
      password?: string;
      fullName?: string;
      role?: string;
      employeeId?: string;
      department?: string;
      shift?: string;
      phone?: string;
      location?: string;
      skills?: string;
      bio?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }

    const sbAdmin = getAdminSupabase();

    if (body.action === "signup") {
      const password = body.password || "";
      if (password.length < 6) {
        return NextResponse.json(
          { error: "Password must be at least 6 characters." },
          { status: 400 }
        );
      }
      const fullName = (body.fullName || "").trim() || email.split("@")[0];
      const role = body.role || "process";

      // Create confirmed user directly via Admin API (bypasses Supabase free 2-email/hr rate limit!)
      if (sbAdmin) {
        const { data: created, error: createErr } = await sbAdmin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName, role },
        });
        if (createErr && !createErr.message.toLowerCase().includes("already")) {
          return NextResponse.json({ error: createErr.message }, { status: 400 });
        }
        if (created?.user) {
          await sbAdmin.from("agent_profiles").upsert({
            id: created.user.id,
            email,
            full_name: fullName,
            role,
            status: "Online",
          });
        }
      }

      // Also save locally so profile edits & offline login always work
      const users = readLocalUsers();
      const idx = users.findIndex((u) => u.email === email);
      const userObj: LocalUser = {
        id: idx >= 0 ? users[idx].id : `usr-${Date.now()}`,
        email,
        passwordHash: hashPwd(password),
        fullName,
        role,
        employeeId: `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
        department: role === "tech" ? "Technical Support" : role === "tl" ? "Operations Leadership" : "Customer Experience",
        shift: "Morning (09:00 AM – 06:00 PM IST)",
        location: "India",
      };
      if (idx >= 0) users[idx] = { ...users[idx], ...userObj };
      else users.push(userObj);
      writeLocalUsers(users);

      return NextResponse.json({
        user: {
          email: userObj.email,
          fullName: userObj.fullName,
          role: userObj.role,
          employeeId: userObj.employeeId,
          department: userObj.department,
          shift: userObj.shift,
          phone: userObj.phone || "",
          location: userObj.location || "India",
          skills: userObj.skills || "",
          bio: userObj.bio || "",
        },
      });
    }

    if (body.action === "signin") {
      const password = body.password || "";
      if (!password) {
        return NextResponse.json({ error: "Password is required." }, { status: 400 });
      }

      const users = readLocalUsers();
      const localMatch = users.find((u) => u.email === email);

      if (sbAdmin) {
        const { data: authData, error: signInErr } =
          await sbAdmin.auth.signInWithPassword({ email, password });

        if (!signInErr && authData.user) {
          const meta = authData.user.user_metadata as Record<string, string> | undefined;
          return NextResponse.json({
            user: {
              email,
              fullName: localMatch?.fullName || meta?.full_name || email.split("@")[0],
              role: localMatch?.role || meta?.role || "process",
              employeeId: localMatch?.employeeId || meta?.employeeId || "EMP-1042",
              department: localMatch?.department || meta?.department || "Customer Experience",
              shift: localMatch?.shift || meta?.shift || "Morning (09:00 AM – 06:00 PM IST)",
              phone: localMatch?.phone || meta?.phone || "",
              location: localMatch?.location || meta?.location || "India",
              skills: localMatch?.skills || meta?.skills || "",
              bio: localMatch?.bio || meta?.bio || "",
            },
          });
        }
      }

      if (!localMatch || localMatch.passwordHash !== hashPwd(password)) {
        return NextResponse.json(
          { error: "Invalid email or password. Please check your credentials or Create Account." },
          { status: 401 }
        );
      }

      return NextResponse.json({
        user: {
          email: localMatch.email,
          fullName: localMatch.fullName,
          role: localMatch.role,
          employeeId: localMatch.employeeId || "EMP-1042",
          department: localMatch.department || "Customer Experience",
          shift: localMatch.shift || "Morning (09:00 AM – 06:00 PM IST)",
          phone: localMatch.phone || "",
          location: localMatch.location || "India",
          skills: localMatch.skills || "",
          bio: localMatch.bio || "",
        },
      });
    }

    if (body.action === "update_profile") {
      const users = readLocalUsers();
      const idx = users.findIndex((u) => u.email === email);
      const updated: LocalUser = {
        id: idx >= 0 ? users[idx].id : `usr-${Date.now()}`,
        email,
        passwordHash: idx >= 0 ? users[idx].passwordHash : "",
        fullName: body.fullName || (idx >= 0 ? users[idx].fullName : email.split("@")[0]),
        role: body.role || (idx >= 0 ? users[idx].role : "process"),
        employeeId: body.employeeId || (idx >= 0 ? users[idx].employeeId : "EMP-1042"),
        department: body.department || "Customer Experience",
        shift: body.shift || "Morning (09:00 AM – 06:00 PM IST)",
        phone: body.phone || "",
        location: body.location || "India",
        skills: body.skills || "",
        bio: body.bio || "",
      };
      if (idx >= 0) users[idx] = updated;
      else users.push(updated);
      writeLocalUsers(users);

      if (sbAdmin) {
        const { data: list } = await sbAdmin.auth.admin.listUsers();
        const sbUser = list?.users?.find((u) => u.email?.toLowerCase() === email);
        if (sbUser) {
          await sbAdmin.auth.admin.updateUserById(sbUser.id, {
            user_metadata: {
              full_name: updated.fullName,
              role: updated.role,
              employeeId: updated.employeeId,
              department: updated.department,
              shift: updated.shift,
              phone: updated.phone,
              location: updated.location,
              skills: updated.skills,
              bio: updated.bio,
            },
          });
          await sbAdmin
            .from("agent_profiles")
            .update({ full_name: updated.fullName, role: updated.role })
            .eq("id", sbUser.id);
        }
      }

      return NextResponse.json({
        user: {
          email: updated.email,
          fullName: updated.fullName,
          role: updated.role,
          employeeId: updated.employeeId,
          department: updated.department,
          shift: updated.shift,
          phone: updated.phone,
          location: updated.location,
          skills: updated.skills,
          bio: updated.bio,
        },
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("Account API error:", err);
    return NextResponse.json({ error: "Authentication service error." }, { status: 500 });
  }
}
