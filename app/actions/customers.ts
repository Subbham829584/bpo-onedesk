"use server";

import { z } from "zod";
import { must, one, mustAffect, parse, runAction } from "@/lib/actions";
import { logAudit } from "@/lib/audit";
import { ACCOUNT_HEALTH, CUSTOMER_TIERS, ORDER_STATUSES } from "@/lib/types";

const id = z.string().trim().min(1).max(100);
const optionalText = (max: number) => z.string().trim().max(max).optional().default("");

const customerSchema = z.object({
  name: z.string().trim().min(2, { error: "Customer name is required." }).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid customer email." })),
  phone: optionalText(40),
  company: optionalText(160),
  tier: z.enum(CUSTOMER_TIERS).default("Standard"),
  location: optionalText(160),
  accountHealth: z.enum(ACCOUNT_HEALTH).default("Healthy"),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});

export type CustomerInput = z.input<typeof customerSchema>;

function toRow(c: z.infer<typeof customerSchema>) {
  return {
    name: c.name,
    email: c.email,
    phone: c.phone,
    company: c.company || "Independent",
    tier: c.tier,
    location: c.location || "—",
    account_health: c.accountHealth,
    tags: c.tags,
  };
}

export async function createCustomer(input: CustomerInput) {
  return runAction(async ({ supabase, me }) => {
    const c = parse(customerSchema, input);
    const row = one(
      await supabase
        .from("customers")
        .insert({ ...toRow(c), created_by: me.id })
        .select("id")
        .single<{ id: string }>()
      );
    return { id: row.id };
  });
}

export async function updateCustomer(customerId: string, input: CustomerInput) {
  return runAction(async ({ supabase }) => {
    const c = parse(customerSchema, input);
    mustAffect(await supabase.from("customers").update(toRow(c)).eq("id", parse(id, customerId)).select("id"), "customer");
  });
}

export async function deleteCustomer(customerId: string) {
  return runAction(
    async ({ supabase, me }) => {
      const cid = parse(id, customerId);
      const { data: before } = await supabase.from("customers").select("name, email").eq("id", cid).maybeSingle<{ name: string; email: string }>();
      mustAffect(await supabase.from("customers").delete().eq("id", cid).select("id"), "customer");
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "customer.deleted",
        targetType: "customer",
        targetId: cid,
        targetLabel: before?.name,
        details: { email: before?.email },
      });
    },
    { roles: ["tl"] }
  );
}

const orderSchema = z.object({
  customerId: id,
  orderId: z.string().trim().min(1, { error: "Order ID is required." }).max(60),
  item: z.string().trim().min(1, { error: "Item is required." }).max(200),
  amount: z.string().trim().min(1, { error: "Amount is required." }).max(40),
  status: z.enum(ORDER_STATUSES),
  trackingNumber: z.string().trim().max(80).optional().default(""),
  orderDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Order date must be YYYY-MM-DD." }),
});

export type OrderInput = z.input<typeof orderSchema>;

export async function createOrder(input: OrderInput) {
  return runAction(async ({ supabase, me }) => {
    const o = parse(orderSchema, input);
    must(
      await supabase.from("customer_orders").insert({
        order_id: o.orderId,
        customer_id: o.customerId,
        item: o.item,
        amount: o.amount,
        status: o.status,
        tracking_number: o.trackingNumber || null,
        order_date: o.orderDate,
        created_by: me.id,
      })
    );
  });
}

export async function updateOrder(orderId: string, input: OrderInput) {
  return runAction(async ({ supabase }) => {
    const o = parse(orderSchema, input);
    mustAffect(
      await supabase
        .from("customer_orders")
        .update({
          item: o.item,
          amount: o.amount,
          status: o.status,
          tracking_number: o.trackingNumber || null,
          order_date: o.orderDate,
        })
        .eq("order_id", parse(id, orderId))
        .select("order_id"),
      "order"
    );
  });
}

export async function deleteOrder(orderId: string) {
  return runAction(async ({ supabase }) => {
    mustAffect(await supabase.from("customer_orders").delete().eq("order_id", parse(id, orderId)).select("order_id"), "order");
  });
}
