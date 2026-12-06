import { analyticsBrowserContext } from "@/features/discovery/analytics-browser-context";
import { analyticsMeasurementId, reportConfirmedAnalytics } from "@/features/discovery/confirmed-analytics-runtime";
import { previousSiteOrigin, siteOrigin } from "@/shared/site-origin";
import { directReservationRef } from "@/features/reservation/calendar-bookings";
import { preparationLink } from "@/features/reservation/experience-preparation-link";
import { giftCalendarTrial } from "@/features/reservation/gift-calendar";
import { after, NextRequest, NextResponse } from "next/server";
import { resumeSharedOrdinaryBooking } from "@/features/reservation/google-calendar";
import { isSlotAvailable, bookSlot, getSlotDateTime, getGroupRemainingCapacity, IntakeStopped, ReservationSlotConflict } from "@/features/reservation/google-calendar";
import {
  sendReservationConfirmation,
  sendReservationNotification,
} from "@/shared/email/mail";
import { saveReservation } from "@/features/reservation/notion";
import { sanitizeString, isValidEmail } from "@/shared/validation";
import { getStripe } from "@/shared/payments/stripe";
import { recordConfirmedLineBooking, reservationLineReportingEnabled } from "@/features/reservation/record-line-booking";

interface ReservationRequest {
  eventId: string;
  experienceType: string;
  email: string;
  name: string;
  nameKana: string;
  birthDate: string;
  phone: string;
  address: string;
  transportation: string;
  howFound: string;
  roastingExperience: string;
  favoriteCoffee: string;
  numberOfGuests: number;
  coffeeDrinkingFrequency: string;
  paymentIntentId?: string;
  cancellationToken?: string;
  location?: string;
  transportFee?: number;
  transportDistance?: number;
}

const REQUIRED_FIELDS: (keyof ReservationRequest)[] = [
  "eventId",
  "experienceType",
  "email",
  "name",
  "nameKana",
  "birthDate",
  "phone",
  "address",
  "transportation",
  "howFound",
  "roastingExperience",
  "favoriteCoffee",
  "numberOfGuests",
  "coffeeDrinkingFrequency",
];


export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;

  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "リクエスト形式が不正です" },
      { status: 400 }
    );
  }

  if (giftCalendarTrial.eventIds.some(id => id === body?.eventId)) {
    return NextResponse.json({ error: "予約枠が見つかりません。" }, { status: 404 });
  }

  // 必須項目チェック（12項目 + eventId + experienceType = 14項目）
  for (const field of REQUIRED_FIELDS) {
    const value = body[field];
    if (value === undefined || value === null || value === "") {
      return NextResponse.json(
        { error: `${field} は必須項目です` },
        { status: 400 }
      );
    }
  }

  // 体験種別を取得（人数上限の判定に使う）
  const experienceTypeForValidation = sanitizeString(body["experienceType"]);

  // 数値チェック（出張焙煎体験は1〜9名、その他は1〜4名）
  const numberOfGuests = Number(body["numberOfGuests"]);
  const maxGuestsForRoute = experienceTypeForValidation === "出張焙煎体験" ? 9 : 4;
  if (isNaN(numberOfGuests) || numberOfGuests < 1 || numberOfGuests > maxGuestsForRoute) {
    return NextResponse.json(
      {
        error:
          experienceTypeForValidation === "出張焙煎体験"
            ? "来店人数は1〜9名で指定してください"
            : "来店人数は1〜4名で指定してください",
      },
      { status: 400 }
    );
  }

  // メール形式チェック
  const email = sanitizeString(body["email"]);
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "メールアドレスの形式が不正です" },
      { status: 400 }
    );
  }

  const eventId = sanitizeString(body["eventId"]);
  const experienceType = sanitizeString(body["experienceType"]);
  const isGroupExperience = experienceType === "グループ焙煎体験";

  // Only a payment confirmed by Stripe can finish after the slot stops
  // accepting new customers. An arbitrary payment ID supplied by a browser
  // is not evidence. This read runs only for a stopped slot.
  let verification: ReturnType<typeof verifyPayment> | undefined;
  async function verifyPayment() {
    const id = body.stripeCheckoutSessionId;
    if (typeof id !== "string" || !/^cs_(?:live|test)_[A-Za-z0-9]{8,160}$/.test(id)) return null;
    const payment = await getStripe().checkout.sessions.retrieve(id);
    const metadata = payment.metadata;
    if (payment.mode !== "payment" || payment.payment_status !== "paid"
        || typeof payment.payment_intent !== "string" || payment.payment_intent !== body.paymentIntentId
        || !metadata || metadata.eventId !== eventId || metadata.experienceType !== experienceType
        || metadata.email !== email || metadata.cancellationToken !== body.cancellationToken
        || Number(metadata.numberOfGuests) !== numberOfGuests) return null;
    return { id, payment, metadata };
  }
  async function allowStopped(stoppedAt: number) {
    const verified = await (verification ??= verifyPayment());
    if (!verified) return false;
    const latest = (verified.payment.created + 1) * 1000;
    const value = verified.metadata.reservationStartedAt;
    const started = value ? Number(value) : latest - 1;
    return Number.isSafeInteger(started) && started > 0 && started <= latest && started < stoppedAt;
  }

  function reportConfirmation(reference: string) {
    if (experienceType === "出張焙煎体験") return;
    const bookingRef=directReservationRef(eventId,reference);
    if (typeof body.stripeCheckoutSessionId === "string") {
      after(async () => {
        try {
          const verified = await (verification ??= verifyPayment());
          if (verified?.metadata.newsletterConsent !== "v1") return;
          const backend = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
          const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
          if (!backend || !key) return;
          const target = new URL("/api/internal/customer-reservation-consent",backend);
          if (target.protocol !== "https:" || target.origin !== backend) return;
          const response = await fetch(target,{method:"POST",redirect:"error",cache:"no-store",
            headers:{authorization:"Bearer "+key,"content-type":"application/json"},
            body:JSON.stringify({reference:bookingRef,email,at:verified.payment.created*1000}),
            signal:AbortSignal.timeout(5000)});
          if (!response.ok) console.warn("[reservation] お知らせの同意を保存できませんでした。");
        } catch { console.warn("[reservation] お知らせの同意を保存できませんでした。"); }
      });
    }
    const context=analyticsBrowserContext(request.headers.get("cookie") ?? "",analyticsMeasurementId());
    if (!context) return;
    after(()=>reportConfirmedAnalytics({...context, name:"booking_complete", reference:bookingRef,
      channel:isGroupExperience ? "group" : "direct",
    }).then(()=>undefined));
  }
  function preparationUrl(reference: string, day: string, time: string) {
    if (experienceType === "出張焙煎体験") return undefined;
    const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
    const configuredOrigin = process.env.MISOCA_PURCHASE_SITE_ORIGIN;
    const origin = configuredOrigin === previousSiteOrigin ? siteOrigin : configuredOrigin;
    const startsAt = Date.parse(`${day}T${time}:00+09:00`);
    if (!key || !origin || !Number.isFinite(startsAt) || startsAt <= Date.now()) return undefined;
    try {
      return preparationLink(origin,key,{kind:"calendar",eventId,startsAt,
        reservationRef:directReservationRef(eventId,reference)});
    } catch { return undefined; }
  }

  if (process.env.MISOCA_ROAST_SHARED_TIME_MODE === "v1" && typeof body.cancellationToken === "string" && body.cancellationToken) {
    try {
      const reference = sanitizeString(body.cancellationToken);
      const recovery = await resumeSharedOrdinaryBooking(eventId, reference, { experienceType, email, guests: numberOfGuests });
      if (recovery) {
        reportConfirmation(reference);
        return NextResponse.json({ success: true, cancellationToken: reference, message: "予約が確定しました",
          date: recovery.date, startTime: recovery.startTime, endTime: recovery.endTime,
          preparationUrl: preparationUrl(reference,recovery.date,recovery.startTime) }, { status: 201,
          headers: { "cache-control": "private, no-store" } });
      }
    } catch {
      return NextResponse.json({ error: "予約の確定状態を確認できませんでした。しばらくしてから再度お試しください" }, { status: 503 });
    }
  }

  // 二重予約防止: イベントがまだ予約可能か確認
  let available: boolean;
  try {
    available = await isSlotAvailable(eventId, { type: experienceType, allowStopped });
  } catch (error) {
    if (error instanceof IntakeStopped) {
      return NextResponse.json({ error: "この枠は受付を停止しました。" }, { status: 410 });
    }
    return NextResponse.json(
      { error: "空き確認に失敗しました。しばらくしてから再度お試しください" },
      { status: 503 }
    );
  }

  if (!available) {
    return NextResponse.json(
      { error: isGroupExperience ? "申し訳ございません。この枠は満席です" : "申し訳ございません。この枠はすでに予約済みです" },
      { status: 409 }
    );
  }

  // グループ: 残り人数チェック（Stripeのwebhook経由でも念のため再確認）
  if (isGroupExperience) {
    let remaining: number | null;
    try {
      remaining = await getGroupRemainingCapacity(eventId);
    } catch {
      return NextResponse.json(
        { error: "空き確認に失敗しました。しばらくしてから再度お試しください" },
        { status: 503 }
      );
    }
    if (remaining === null || numberOfGuests > remaining) {
      return NextResponse.json(
        {
          error: remaining !== null && remaining > 0
            ? `この枠の残り受付人数は${remaining}名です`
            : "申し訳ございません。この枠は満席です",
          remainingCapacity: remaining ?? 0,
        },
        { status: 409 }
      );
    }
  }

  // キャンセルトークン: Stripe決済フローではmetadataから渡される。直接予約の場合は新規生成
  const cancellationToken =
    typeof body["cancellationToken"] === "string" && body["cancellationToken"]
      ? sanitizeString(body["cancellationToken"])
      : crypto.randomUUID();

  const paymentIntentId =
    typeof body["paymentIntentId"] === "string" && body["paymentIntentId"]
      ? sanitizeString(body["paymentIntentId"])
      : undefined;

  const isOnsite = experienceType === "出張焙煎体験";
  const location = isOnsite
    ? sanitizeString(body["location"])
    : undefined;
  const transportFee =
    isOnsite && typeof body["transportFee"] === "number"
      ? (body["transportFee"] as number)
      : undefined;
  const transportDistance =
    isOnsite && typeof body["transportDistance"] === "number"
      ? (body["transportDistance"] as number)
      : undefined;

  let sharedPending = false;
  try {
    sharedPending = await bookSlot(eventId, {
      name: sanitizeString(body["name"]),
      nameKana: sanitizeString(body["nameKana"]),
      email,
      phone: sanitizeString(body["phone"]),
      birthDate: sanitizeString(body["birthDate"]),
      address: sanitizeString(body["address"]),
      transportation: sanitizeString(body["transportation"]),
      howFound: sanitizeString(body["howFound"]),
      roastingExperience: sanitizeString(body["roastingExperience"]),
      favoriteCoffee: sanitizeString(body["favoriteCoffee"]),
      numberOfGuests,
      coffeeDrinkingFrequency: sanitizeString(body["coffeeDrinkingFrequency"]),
      experienceType,
      cancellationToken,
      paymentIntentId,
      location,
      transportFee,
      transportDistance,
    }, allowStopped) === "pending";
  } catch (error) {
    if (error instanceof IntakeStopped) {
      return NextResponse.json({ error: "この枠は受付を停止しました。" }, { status: 410 });
    }
    if (error instanceof ReservationSlotConflict) {
      return NextResponse.json({ error: "予約枠の状況が変わりました。決済が済んでいる場合はお問い合わせください。" }, { status: 422 });
    }
    return NextResponse.json(
      { error: "予約処理に失敗しました。しばらくしてから再度お試しください" },
      { status: 500 }
    );
  }

  if (body.reportLineBooking === true && reservationLineReportingEnabled()) {
    after(async () => {
      try {
        const verified = await (verification ??= verifyPayment());
        if (verified?.payment.livemode) await recordConfirmedLineBooking(verified.metadata.lineCampaign, verified.id);
      } catch {
        console.warn("[reservation] LINEの予約集計のための支払い確認ができませんでした。");
      }
    });
  }

  // イベント日時を取得（メール・Notion用）
  let date = "";
  let startTime = "";
  let endTime = "";
  try {
    const slotDateTime = await getSlotDateTime(eventId);
    date = slotDateTime.date;
    startTime = slotDateTime.startTime;
    endTime = slotDateTime.endTime;
  } catch {
    // 日時取得失敗は致命的ではない
  }

  const mailParams = {
    eventId,
    experienceType: sanitizeString(body["experienceType"]),
    date,
    startTime,
    endTime,
    name: sanitizeString(body["name"]),
    nameKana: sanitizeString(body["nameKana"]),
    email,
    phone: sanitizeString(body["phone"]),
    birthDate: sanitizeString(body["birthDate"]),
    address: sanitizeString(body["address"]),
    transportation: sanitizeString(body["transportation"]),
    howFound: sanitizeString(body["howFound"]),
    roastingExperience: sanitizeString(body["roastingExperience"]),
    favoriteCoffee: sanitizeString(body["favoriteCoffee"]),
    numberOfGuests,
    coffeeDrinkingFrequency: sanitizeString(body["coffeeDrinkingFrequency"]),
    cancellationToken,
  };

  // メール送信（失敗しても予約自体はキャンセルしない）
  try {
    await sendReservationConfirmation(mailParams);
  } catch (err) {
    console.error("[reservation] 予約確認メール送信失敗:", err);
  }

  try {
    await sendReservationNotification(mailParams);
  } catch (err) {
    console.error("[reservation] 予約通知メール送信失敗:", err);
  }

  // Notion保存（失敗しても予約自体はキャンセルしない）
  try {
    await saveReservation({
      eventId,
      experienceType: mailParams.experienceType,
      date,
      startTime,
      endTime,
      name: mailParams.name,
      nameKana: mailParams.nameKana,
      email: mailParams.email,
      phone: mailParams.phone,
      address: mailParams.address,
      numberOfGuests,
      transportation: mailParams.transportation,
      howFound: mailParams.howFound,
      roastingExperience: mailParams.roastingExperience,
      favoriteCoffee: mailParams.favoriteCoffee,
      coffeeDrinkingFrequency: mailParams.coffeeDrinkingFrequency,
      location,
      transportFee,
      transportDistance,
    });
  } catch (err) {
    console.error("[reservation] Notion保存失敗:", err);
  }

  if (sharedPending) {
    return NextResponse.json({ error: "予約の確定状態を確認できませんでした。しばらくしてから再度お試しください",
      cancellationToken }, { status: 503 });
  }

  reportConfirmation(cancellationToken);
  return NextResponse.json(
    {
      success: true,
      cancellationToken,
      message: "予約が確定しました",
      date,
      startTime,
      endTime,
      preparationUrl: date && startTime ? preparationUrl(cancellationToken,date,startTime) : undefined,
    },
    { status: 201, headers: { "cache-control": "private, no-store" } }
  );
}
