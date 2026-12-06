import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/shared/payments/stripe";
import { sendOrderNotification, sendCustomerConfirmation } from "@/shared/email/mail";
import type Stripe from "stripe";

const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

// Simple in-memory set to prevent duplicate processing of the same event
// (Stripe retries webhooks if our response is slow or fails)
const processedEvents = new Set<string>();
const MAX_PROCESSED_EVENTS = 1000;

export async function POST(request: NextRequest) {
  const body = await request.text();
  const sig = request.headers.get("stripe-signature");

  if (!sig || !endpointSecret) {
    return NextResponse.json(
      { error: "Missing signature or webhook secret" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    event = getStripe().webhooks.constructEvent(body, sig, endpointSecret);
  } catch {
    console.error("STRIPE_WEBHOOK_SIGNATURE_INVALID");
    return NextResponse.json(
      { error: "Invalid webhook signature" },
      { status: 400 }
    );
  }

  // Idempotency: skip already-processed events
  if (processedEvents.has(event.id)) {
    console.info("STRIPE_WEBHOOK_DUPLICATE");
    return NextResponse.json({ received: true });
  }
  processedEvents.add(event.id);
  // Prevent unbounded growth
  if (processedEvents.size > MAX_PROCESSED_EVENTS) {
    const first = processedEvents.values().next().value;
    if (first) processedEvents.delete(first);
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;

      // Parse items from metadata
      let items: { name: string; qty: number }[] = [];
      try {
        items = JSON.parse(session.metadata?.items || "[]");
      } catch {
        // ignore
      }

      const sessionAny = session as unknown as Record<string, unknown>;
      const shipping = (sessionAny["shipping_details"] || null) as {
        address?: {
          line1: string | null;
          line2: string | null;
          city: string | null;
          state: string | null;
          postal_code: string | null;
          country: string | null;
        };
        phone?: string | null;
      } | null;

      // Send email notification
      const isGiftTicket = session.metadata?.is_gift_ticket === "true";
      const orderData = {
        sessionId: session.id,
        customerEmail: session.customer_details?.email || null,
        customerName: session.customer_details?.name || null,
        phone: session.customer_details?.phone || shipping?.phone || null,
        address: shipping?.address || null,
        amountTotal: session.amount_total || 0,
        items,
        isGiftTicket,
      };

      // オーナーに注文通知メール
      try {
        await sendOrderNotification(orderData);
      } catch {
        console.error("STRIPE_WEBHOOK_OWNER_EMAIL_FAILED");
      }

      // 顧客に注文確認メール（メールアドレスがある場合）
      if (session.customer_details?.email) {
        try {
          await sendCustomerConfirmation(orderData);
        } catch {
          console.error("STRIPE_WEBHOOK_CUSTOMER_EMAIL_FAILED");
        }
      }

      console.info("STRIPE_PAYMENT_COMPLETED");
      break;
    }

    case "payment_intent.payment_failed": {
      console.error("STRIPE_PAYMENT_FAILED");
      break;
    }

    default:
      console.info("STRIPE_WEBHOOK_UNHANDLED");
  }

  return NextResponse.json({ received: true });
}
