"use server";

import { z } from "zod";
import { mustAffect, parse, runAction } from "@/lib/actions";
import { AGENT_STATUSES } from "@/lib/types";

const optional = (max: number) => z.string().trim().max(max).optional().default("");

const profileSchema = z.object({
  fullName: z.string().trim().min(2, { error: "Name must be at least 2 characters." }).max(120),
  phone: optional(40),
  location: optional(160),
  shift: optional(120),
  skills: optional(500),
  bio: optional(2000),
});

export type ProfileInput = z.input<typeof profileSchema>;

export async function updateMyProfile(input: ProfileInput) {
  return runAction(async ({ supabase, me }) => {
    const p = parse(profileSchema, input);
    mustAffect(
      await supabase
        .from("agent_profiles")
        .update({
          full_name: p.fullName,
          phone: p.phone || null,
          location: p.location || null,
          shift: p.shift || null,
          skills: p.skills || null,
          bio: p.bio || null,
        })
        .eq("id", me.id)
        .select("id"),
      "profile"
    );
  });
}

export async function updateMyStatus(status: string) {
  return runAction(async ({ supabase, me }) => {
    const s = parse(z.enum(AGENT_STATUSES), status);
    mustAffect(
      await supabase
        .from("agent_profiles")
        .update({ status: s, last_seen_at: new Date().toISOString() })
        .eq("id", me.id)
        .select("id"),
      "profile"
    );
  });
}
