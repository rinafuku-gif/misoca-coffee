import { NextRequest, NextResponse } from "next/server";
import { cancelSlot } from "@/features/reservation/google-calendar";
import { experienceCancellationRate } from "@/features/reservation/cancellation-policy";
import {
  sendCancellationConfirmation,
  sendCancellationNotification,
} from "@/shared/email/mail";
import { cancelReservation } from "@/features/reservation/notion";
import { sanitizeString } from "@/shared/validation";

interface CancelRequest {
  eventId: string;
  cancellationToken: string;
}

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

  const { eventId: rawEventId, cancellationToken: rawToken } =
    body as Partial<CancelRequest>;

  if (!rawEventId || !rawToken) {
    return NextResponse.json(
      { error: "eventId と cancellationToken は必須項目です" },
      { status: 400 }
    );
  }

  const eventId = sanitizeString(rawEventId);
  const cancellationToken = sanitizeString(rawToken);

  if (!eventId || !cancellationToken) {
    return NextResponse.json(
      { error: "eventId と cancellationToken は必須項目です" },
      { status: 400 }
    );
  }

  let cancelledInfo: Awaited<ReturnType<typeof cancelSlot>>;
  try {
    cancelledInfo = await cancelSlot(eventId, cancellationToken);
  } catch {
    return NextResponse.json(
      { error: "キャンセル処理に失敗しました。しばらくしてから再度お試しください" },
      { status: 500 }
    );
  }

  if (!cancelledInfo) {
    return NextResponse.json(
      { error: "キャンセルトークンが一致しません" },
      { status: 403 }
    );
  }

  if ("recovered" in cancelledInfo) {
    return NextResponse.json({ success: true, message: "予約をキャンセルしました", refundSucceeded: null });
  }

  const feeRate = experienceCancellationRate(cancelledInfo.date, Date.now());
  const refundRequired = Boolean(cancelledInfo.paymentIntentId) && feeRate < 100;

  const mailParams = {
    name: cancelledInfo.name,
    email: cancelledInfo.email,
    experienceType: cancelledInfo.experienceType,
    date: cancelledInfo.date,
    startTime: cancelledInfo.startTime,
  };

  // メール送信（失敗してもキャンセル自体は完了扱い）
  if (mailParams.email) {
    try {
      await sendCancellationConfirmation(mailParams);
    } catch (err) {
      console.error("[cancel] キャンセル確認メール送信失敗:", err);
    }
  }

  try {
    await sendCancellationNotification({
      ...mailParams,
      ...(refundRequired
        ? { name: `${mailParams.name}（キャンセル料${feeRate}%・Stripeで手動返金をご確認ください）` }
        : {}),
    });
  } catch (err) {
    console.error("[cancel] キャンセル通知メール送信失敗:", err);
  }

  // Notionステータス更新（失敗してもキャンセル自体は完了扱い）
  try {
    await cancelReservation(eventId);
  } catch (err) {
    console.error("[cancel] Notion更新失敗:", err);
  }

  if (cancelledInfo.sharedPending) {
    return NextResponse.json({ error: "枠の再開を確認できませんでした。しばらくしてから再度お試しください" }, { status: 503 });
  }

  return NextResponse.json(
    {
      success: true,
      message: "予約をキャンセルしました",
      refundSucceeded: null,
    },
    { status: 200 }
  );
}
