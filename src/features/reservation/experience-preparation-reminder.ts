type Preparation = { url: string; answered: boolean };
type Reminder = { name: string; date: string; stage: "week" | "day"; preparation: Preparation };

export function preparationReminderCopy({ name, date, stage, preparation }: Reminder) {
  const when = stage === "week" ? "1週間前" : "前日";
  const schedule = "ご予約日時　" + date + "（日本時間）";
  const guidance = preparation.answered ? [] : [
    stage === "day"
      ? "事前フォームの回答がまだ届いていません。体験当日までに必ずご記入ください。"
      : "焙煎の好み診断を含む事前フォームを、体験当日までに必ずご記入ください。",
    preparation.url,
    "",
  ];
  return {
    line: [
      "三十日珈琲です。焙煎体験の" + when + "のご案内です。", schedule, "", ...guidance,
      "日程のご相談は、このLINEにご返信ください。当日お会いできるのを楽しみにしています。",
    ].join("\n"),
    email: {
      subject: "【三十日珈琲】焙煎体験の" + when + "のご案内",
      text: [
        name + " 様", "", "三十日珈琲です。焙煎体験の" + when + "のご案内です。", schedule, "", ...guidance,
        "日程のご相談は、このメールにご返信ください。当日お会いできるのを楽しみにしています。", "", "三十日珈琲",
      ].join("\n"),
    },
  };
}
