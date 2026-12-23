import type { Lang } from "@peitho/shared";

/** The message to the other side when no model writes it, and the name of each language for when one does. */
export const DRAFTS: Record<Lang, { name: string; none: string; overlap: string; price: string }> = {
  en: {
    name: "English",
    none: `Hi! We checked "{title}" on Peitho and our ranges don't overlap this time. Would a smaller scope, a different start date or different payment terms work for you?`,
    overlap: `Hi! We checked "{title}" on Peitho and our ranges overlap.{drawn} Shall we agree the details and put it in writing?`,
    price: " The price it drew is {price}.",
  },
  de: {
    name: "German",
    none: "Hallo! Wir haben „{title}“ auf Peitho geprüft, und unsere Preisspannen überschneiden sich diesmal nicht. Würde ein kleinerer Umfang, ein anderes Startdatum oder andere Zahlungsbedingungen für Sie passen?",
    overlap: "Hallo! Wir haben „{title}“ auf Peitho geprüft, und unsere Preisspannen überschneiden sich.{drawn} Wollen wir die Einzelheiten klären und schriftlich festhalten?",
    price: " Der gezogene Preis ist {price}.",
  },
  es: {
    name: "Spanish",
    none: "¡Hola! Comparamos «{title}» en Peitho y esta vez nuestros rangos no se cruzan. ¿Te vendría bien un alcance menor, otra fecha de inicio u otras condiciones de pago?",
    overlap: "¡Hola! Comparamos «{title}» en Peitho y nuestros rangos se cruzan.{drawn} ¿Acordamos los detalles y lo ponemos por escrito?",
    price: " El precio sorteado es {price}.",
  },
  fr: {
    name: "French",
    none: "Bonjour ! Nous avons comparé nos prix pour « {title} » sur Peitho et nos fourchettes ne se recoupent pas cette fois-ci. Est-ce qu'un périmètre plus réduit, une autre date de début ou d'autres conditions de paiement vous conviendraient ?",
    overlap: "Bonjour ! Nous avons comparé nos prix pour « {title} » sur Peitho et nos fourchettes se recoupent.{drawn} Voulez-vous que nous convenions des détails et que nous mettions cela par écrit ?",
    price: " Le prix tiré au sort est de {price}.",
  },
  it: {
    name: "Italian",
    none: "Buongiorno! Abbiamo confrontato i prezzi per «{title}» su Peitho e questa volta i nostri intervalli non si sovrappongono. Le andrebbe bene un lavoro più contenuto, un'altra data di inizio o altre condizioni di pagamento?",
    overlap: "Buongiorno! Abbiamo confrontato i prezzi per «{title}» su Peitho e i nostri intervalli si sovrappongono.{drawn} Vogliamo concordare i dettagli e mettere tutto per iscritto?",
    price: " Il prezzo estratto è {price}.",
  },
  pt: {
    name: "Brazilian Portuguese",
    none: "Oi! Comparamos “{title}” na Peitho e desta vez nossas faixas não se cruzam. Um escopo menor, outra data de início ou outras condições de pagamento funcionariam para você?",
    overlap: "Oi! Comparamos “{title}” na Peitho e nossas faixas se cruzam.{drawn} Vamos combinar os detalhes e colocar por escrito?",
    price: " O preço sorteado é {price}.",
  },
  ru: {
    name: "Russian",
    none: "Здравствуйте! Мы сравнили цены по сделке «{title}» на Peitho, и в этот раз наши диапазоны не пересекаются. Подойдут ли вам меньший объём работы, другая дата начала или другие условия оплаты?",
    overlap: "Здравствуйте! Мы сравнили цены по сделке «{title}» на Peitho, и наши диапазоны пересекаются.{drawn} Обсудим детали и закрепим всё письменно?",
    price: " Выбранная цена: {price}.",
  },
  ar: {
    name: "Arabic",
    none: "مرحبًا! تحققنا من «{title}» على Peitho، ونطاقانا لا يتقاطعان هذه المرة. هل يناسبك نطاق عمل أصغر أو تاريخ بدء مختلف أو شروط دفع مختلفة؟",
    overlap: "مرحبًا! تحققنا من «{title}» على Peitho، ونطاقانا يتقاطعان.{drawn} هل نتفق على التفاصيل ونوثّقها كتابةً؟",
    price: " السعر المسحوب هو {price}.",
  },
  hi: {
    name: "Hindi",
    none: "नमस्ते! हमने Peitho पर “{title}” के लिए जाँच की और इस बार हमारी रेंज ओवरलैप नहीं करतीं। क्या काम का छोटा दायरा, शुरू होने की कोई दूसरी तारीख या भुगतान की दूसरी शर्तें आपके लिए ठीक रहेंगी?",
    overlap: "नमस्ते! हमने Peitho पर “{title}” के लिए जाँच की और हमारी रेंज ओवरलैप करती हैं।{drawn} क्या हम बारीकियाँ तय करके इसे लिखित रूप दे दें?",
    price: " चुनी गई कीमत {price} है।",
  },
  id: {
    name: "Indonesian",
    none: "Halo! Kita sudah membandingkan “{title}” di Peitho dan kali ini rentang kita tidak beririsan. Apakah lingkup yang lebih kecil, tanggal mulai lain, atau ketentuan pembayaran lain cocok untuk Anda?",
    overlap: "Halo! Kita sudah membandingkan “{title}” di Peitho dan rentang kita beririsan.{drawn} Bagaimana kalau kita sepakati detailnya dan menuangkannya secara tertulis?",
    price: " Harga hasil undiannya {price}.",
  },
  zh: {
    name: "Simplified Chinese",
    none: "你好！我们在 Peitho 上比较了“{title}”，这次双方的价格范围没有重叠。缩小工作范围、换个开始日期或调整付款条件，对你来说可以吗？",
    overlap: "你好！我们在 Peitho 上比较了“{title}”，双方的价格范围有重叠。{drawn}我们把细节商定下来，写成书面约定，好吗？",
    price: "它抽取的价格是 {price}。",
  },
  ja: {
    name: "Japanese",
    none: "こんにちは。Peithoで「{title}」を確認したところ、今回は範囲が重なりませんでした。作業範囲を小さくする、開始日を変える、支払い条件を変えるといった形ではいかがでしょうか？",
    overlap: "こんにちは。Peithoで「{title}」を確認したところ、範囲が重なりました。{drawn}詳細を決めて、書面に残しませんか？",
    price: "選ばれた価格は{price}です。",
  },
  ko: {
    name: "Korean",
    none: "안녕하세요! Peitho에서 “{title}” 건을 확인해 봤는데, 이번에는 서로 범위가 겹치지 않았어요. 작업 범위를 줄이거나 시작일 또는 결제 조건을 바꾸면 괜찮으실까요?",
    overlap: "안녕하세요! Peitho에서 “{title}” 건을 확인해 봤는데, 서로 범위가 겹쳐요.{drawn} 세부 내용을 정하고 문서로 남길까요?",
    price: " 뽑힌 가격: {price}.",
  },
};
