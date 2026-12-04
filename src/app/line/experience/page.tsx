import type { Metadata } from "next";
import { chatUrl, LineGuide, mainLink } from "../guide";

export const metadata: Metadata = {
  title: "体験記録の受け取り方 | 三十日珈琲",
  description: "焙煎体験当日の写真と焙煎記録を、三十日珈琲のLINEから受け取る手順です。",
};

export default function ExperienceGuide() {
  return <LineGuide title="体験記録を受け取る">
    <p>自分で焙煎したときのグラフと、当日の写真をLINEでお届けします。</p>
    <ol className="list-decimal space-y-3 pl-6">
      <li>体験当日に、スタッフが案内する受け取り用QRを読み取ります。</li>
      <li>三十日珈琲のLINEが開いたら、入力されている予約コード付きのメッセージを送信してください。</li>
      <li>準備ができるとLINEに体験記録が届きます。開ける期間中に、残したい写真を端末に保存できます。</li>
    </ol>
    <p>QRが手元にない場合や記録が開けない場合は、体験日を添えてLINEでご相談ください。</p>
    <a className={mainLink} href={chatUrl}>三十日珈琲のLINEを開く</a>
  </LineGuide>;
}
