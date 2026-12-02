/** Emoji for reactions: a few categories, each line "emoji English words Thai words" (searchable in both languages). */
const raw = (s: string): [string, string][] =>
  s
    .trim()
    .split('\n')
    .map((l) => {
      const i = l.indexOf(' ');
      return [l.slice(0, i), l.slice(i + 1).toLowerCase()] as [string, string];
    });

export interface EmojiCat {
  id: string;
  label: string;
  icon: string;
  items: [string, string][];
}

export const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '🔥'];

export const EMOJI_CATS: EmojiCat[] = [
  {
    id: 'thai',
    label: 'ไทย ๆ',
    icon: '🇹🇭',
    items: raw(`
🙏 pray thanks please wai ไหว้ ขอบคุณ ขอร้อง
🙇‍♀️ bow sorry thank ขอบคุณ ขอโทษ โค้ง ผู้หญิง
🙇‍♂️ bow sorry thank ขอบคุณ ขอโทษ โค้ง ผู้ชาย
🇹🇭 thailand flag ไทย ธงชาติ
🥭 mango มะม่วง
🍜 noodles ramen ก๋วยเตี๋ยว บะหมี่
🍛 curry rice ข้าวแกง ข้าวราดแกง
🍚 rice ข้าว
🥥 coconut มะพร้าว
🍌 banana กล้วย
🍍 pineapple สับปะรด
🌶️ chili spicy เผ็ด พริก
🧋 bubble tea milk tea ชานม ชาไข่มุก
☕ coffee กาแฟ
🛵 scooter motorbike มอเตอร์ไซค์ มอไซค์
🛺 tuk tuk ตุ๊กตุ๊ก
🐘 elephant ช้าง
🪷 lotus บัว ดอกบัว
🛕 temple วัด
🥢 chopsticks ตะเกียบ
💸 money wings จ่ายเงิน เงินหาย
🫶 heart hands love รักนะ
🤭 giggle hand over mouth ขำ หัวเราะ
😅 sweat smile เหงื่อ เขิน ฮา
🥲 smile tear ยิ้มทั้งน้ำตา ซึ้ง
🫡 salute ทำความเคารพ รับทราบ
💪 strong muscle fight สู้ๆ แข็งแรง
🤝 handshake deal ตกลง จับมือ
🎊 confetti party ฉลอง
🪭 fan พัด
`),
  },
  {
    id: 'smile',
    label: 'หน้า',
    icon: '😀',
    items: raw(`
😀 grin happy ยิ้ม ดีใจ
😃 smile open ยิ้มกว้าง
😄 smile laugh หัวเราะ
😁 beam grin ยิ้มฟันขาว
😆 laugh squint ขำ
😅 sweat smile เหงื่อ เขิน
🤣 rofl rolling laugh ขำกลิ้ง
😂 joy laugh tears ขำน้ำตาไหล ฮา
🙂 slight smile ยิ้มบางๆ
🙃 upside down ยิ้มกลับหัว
😉 wink smileขยิบตา
😊 blush happy เขิน ยิ้มแก้มแดง
😇 angel innocent นางฟ้า
🥰 love hearts รัก หลงรัก
😍 heart eyes รักมาก ตาหัวใจ
🤩 star struck wow ตาเป็นประกาย
😘 kiss จูบ
😋 yum delicious อร่อย
😛 tongue ลิ้น
😜 wink tongue ล้อเล่น
🤪 zany crazy บ้า
🤗 hug กอด
🤔 thinking think คิด สงสัย
🤨 raised eyebrow ไม่เชื่อ
😐 neutral เฉย
😑 expressionless เฉยชา
😶 no mouth เงียบ
🙄 eye roll เอือม
😏 smirk ยิ้มมุมปาก
😒 unamused ไม่พอใจ
😬 grimace อึ้ง
😮 wow surprised open mouth ตกใจ ว้าว
😯 hushed เอ๊ะ
😲 astonished ช็อก
🥺 pleading ขอร้อง น่าสงสาร
😢 cry sad ร้องไห้ เศร้า
😭 sob loud cry ร้องไห้หนัก
😤 triumph หงุดหงิด
😠 angry โกรธ
😡 rage โมโห
🤯 mind blown ปวดหัว หัวระเบิด
😱 scream fear กลัว
😰 anxious worry กังวล
😓 sweat down เหนื่อย
😴 sleep sleepy นอน ง่วง
🥱 yawn หาว
😷 mask sick หน้ากาก ป่วย
🤒 fever sick ไข้
🤢 nauseated คลื่นไส้
🥳 party celebrate ปาร์ตี้ ฉลอง
😎 cool sunglasses เท่ แว่นดำ
🤓 nerd เนิร์ด
🧐 monocle ตรวจสอบ
🫠 melting ละลาย
🫣 peeking แอบมอง
😈 devil ปีศาจ
💀 skull dead ตาย ขำตาย
👻 ghost ผี
🤡 clown ตัวตลก
🤖 robot หุ่นยนต์
🙈 see no evil ปิดตา
`),
  },
  {
    id: 'hand',
    label: 'มือ',
    icon: '👍',
    items: raw(`
👍 thumbs up like ok ถูกใจ ดี เยี่ยม
👎 thumbs down dislike ไม่ชอบ
👌 ok perfect โอเค
✌️ victory peace ชนะ สันติภาพ
🤞 crossed fingers ขอให้โชคดี
🤟 love you rock
🤘 rock on ร็อค
🤙 call me
👋 wave hello bye โบกมือ สวัสดี
🖐️ hand stop มือ
✋ raised hand high five ยกมือ
👏 clap applause ปรบมือ
🙌 raised hands hooray ยกมือเชียร์
👐 open hands
🤲 palms up
🙏 pray thanks ขอบคุณ ไหว้
🤝 handshake ตกลง จับมือ
💪 muscle strong แข็งแรง สู้ๆ
👊 fist bump กำปั้น
✊ fist raised
🫶 heart hands รัก
🫰 snap finger heart ฟิงเกอร์ฮาร์ท
👆 point up ชี้ขึ้น
👇 point down ชี้ลง
👉 point right ชี้ขวา
👈 point left ชี้ซ้าย
☝️ index up
✍️ writing เขียน
🫵 point at you ชี้คุณ
🧠 brain สมอง
👀 eyes look มอง ตา
`),
  },
  {
    id: 'heart',
    label: 'หัวใจ',
    icon: '❤️',
    items: raw(`
❤️ red heart love รัก หัวใจแดง
🧡 orange heart หัวใจส้ม
💛 yellow heart หัวใจเหลือง
💚 green heart หัวใจเขียว
💙 blue heart หัวใจฟ้า
💜 purple heart หัวใจม่วง
🖤 black heart หัวใจดำ
🤍 white heart หัวใจขาว
🤎 brown heart หัวใจน้ำตาล
💔 broken heart อกหัก
❤️‍🔥 heart on fire
💕 two hearts
💞 revolving hearts
💓 beating heart
💗 growing heart
💖 sparkling heart
💘 heart arrow
💝 heart gift
💯 hundred 100 เต็มร้อย
💢 anger โกรธ
💥 boom bang
✨ sparkles แวววาว
🌟 glowing star ดาว
⭐ star ดาว
🔥 fire hot lit ไฟ ร้อนแรง
🎉 party popper hooray ฉลอง ยินดี
🎊 confetti ฉลอง
💫 dizzy
`),
  },
  {
    id: 'animal',
    label: 'สัตว์',
    icon: '🐱',
    items: raw(`
🐶 dog หมา สุนัข
🐱 cat แมว
🐭 mouse หนู
🐹 hamster แฮมสเตอร์
🐰 rabbit กระต่าย
🦊 fox จิ้งจอก
🐻 bear หมี
🐼 panda แพนด้า
🐨 koala โคอาล่า
🐯 tiger เสือ
🦁 lion สิงโต
🐮 cow วัว
🐷 pig หมู
🐸 frog กบ
🐵 monkey ลิง
🐔 chicken ไก่
🐧 penguin เพนกวิน
🐦 bird นก
🦆 duck เป็ด
🦉 owl นกฮูก
🐴 horse ม้า
🦄 unicorn ยูนิคอร์น
🐝 bee ผึ้ง
🦋 butterfly ผีเสื้อ
🐌 snail หอยทาก
🐢 turtle เต่า
🐍 snake งู
🐙 octopus ปลาหมึก
🐠 fish ปลา
🐬 dolphin โลมา
🐳 whale วาฬ
🦈 shark ฉลาม
🐘 elephant ช้าง
🦒 giraffe ยีราฟ
🐊 crocodile จระเข้
🌸 cherry blossom ดอกไม้
🌹 rose กุหลาบ
🌻 sunflower ทานตะวัน
🌴 palm tree ต้นปาล์ม
🌳 tree ต้นไม้
🍀 clover โชคดี
🌈 rainbow รุ้ง
☀️ sun แดด พระอาทิตย์
🌙 moon พระจันทร์
⛈️ storm พายุ ฝน
❄️ snow หิมะ
`),
  },
  {
    id: 'food',
    label: 'อาหาร',
    icon: '🍜',
    items: raw(`
🍎 apple แอปเปิล
🍊 orange ส้ม
🍋 lemon มะนาว
🍌 banana กล้วย
🍉 watermelon แตงโม
🍇 grapes องุ่น
🍓 strawberry สตรอว์เบอร์รี
🥭 mango มะม่วง
🍍 pineapple สับปะรด
🥥 coconut มะพร้าว
🍑 peach พีช
🍒 cherries เชอร์รี่
🥑 avocado อะโวคาโด
🍅 tomato มะเขือเทศ
🌽 corn ข้าวโพด
🥕 carrot แครอท
🌶️ chili พริก เผ็ด
🍞 bread ขนมปัง
🥐 croissant ครัวซองต์
🧀 cheese ชีส
🍳 egg fried ไข่ดาว
🥓 bacon เบคอน
🍔 burger เบอร์เกอร์
🍟 fries เฟรนช์ฟราย
🍕 pizza พิซซ่า
🌭 hotdog ฮอทดอก
🌮 taco ทาโก้
🍜 noodles ก๋วยเตี๋ยว
🍲 stew pot หม้อไฟ ต้ม
🍛 curry แกง
🍚 rice ข้าว
🍣 sushi ซูชิ
🍤 shrimp กุ้ง
🍢 skewer oden ไม้เสียบ
🍡 dango ขนมเสียบไม้
🍦 ice cream ไอศกรีม
🍰 cake เค้ก
🎂 birthday cake วันเกิด
🍩 donut โดนัท
🍪 cookie คุกกี้
🍫 chocolate ช็อกโกแลต
🍿 popcorn ป๊อปคอร์น
☕ coffee กาแฟ
🍵 tea ชา
🧋 bubble tea ชานม
🥤 cup soda น้ำอัดลม
🍺 beer เบียร์
🍻 cheers beers ชนแก้ว
🍷 wine ไวน์
🥂 champagne cheers
🧊 ice น้ำแข็ง
`),
  },
  {
    id: 'object',
    label: 'ของ',
    icon: '💡',
    items: raw(`
⚽ soccer football ฟุตบอล
🏀 basketball บาสเกตบอล
🎾 tennis เทนนิส
🏸 badminton แบดมินตัน
🎮 game controller เกม
🎲 dice ลูกเต๋า
♟️ chess หมากรุก
🃏 joker card ไพ่
🎯 dart target เป้า
🏆 trophy ถ้วยรางวัล
🥇 gold medal เหรียญทอง
🎁 gift ของขวัญ
🎈 balloon ลูกโป่ง
🎵 music note เพลง
🎤 mic ไมค์ ร้องเพลง
🎧 headphones หูฟัง
📷 camera กล้อง
💻 laptop คอมพิวเตอร์
📱 phone มือถือ
⌚ watch นาฬิกา
💡 bulb idea ไอเดีย หลอดไฟ
🔋 battery แบตเตอรี่
📚 books หนังสือ
📝 memo note จด บันทึก
📌 pin ปักหมุด
📎 clip คลิป
🔗 link ลิงก์
🔒 lock ล็อก
🔑 key กุญแจ
🧹 broom กวาด
🧺 basket ตะกร้า
🛒 cart รถเข็น
💰 money bag เงิน
💵 dollar เงิน
💳 card บัตร
🚗 car รถยนต์
🚌 bus รถเมล์
🚆 train รถไฟ
✈️ plane เครื่องบิน
🛵 scooter มอไซค์
🚲 bicycle จักรยาน
🏠 house บ้าน
🏢 office ออฟฟิศ
⏰ alarm clock นาฬิกาปลุก
⌛ hourglass เวลา
🔔 bell กระดิ่ง แจ้งเตือน
🛠️ tools เครื่องมือ
`),
  },
  {
    id: 'symbol',
    label: 'สัญลักษณ์',
    icon: '✅',
    items: raw(`
✅ check done เสร็จ ถูกต้อง
☑️ checkbox
✔️ check mark
❌ cross wrong ผิด
❎ cross button
⭕ circle
⚠️ warning ระวัง
🚫 prohibited ห้าม
❓ question คำถาม
❗ exclamation สำคัญ
‼️ double exclamation
💤 zzz นอน
🆗 ok
🆕 new ใหม่
🆒 cool
🔴 red circle วงกลมแดง
🟠 orange circle
🟡 yellow circle
🟢 green circle
🔵 blue circle
🟣 purple circle
⬆️ up arrow ขึ้น
⬇️ down arrow ลง
➡️ right arrow ขวา
⬅️ left arrow ซ้าย
🔄 refresh รีเฟรช
➕ plus บวก
➖ minus ลบ
♻️ recycle
🔜 soon เร็วๆ นี้
🏁 finish flag เส้นชัย
🚩 red flag ธง
1️⃣ one หนึ่ง
2️⃣ two สอง
3️⃣ three สาม
🔟 ten สิบ
`),
  },
];

/** Every emoji of the categories that match the words typed (English or Thai), at most `limit`. */
export function searchEmoji(query: string, limit = 80): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: string[] = [];
  for (const c of EMOJI_CATS)
    for (const [e, k] of c.items) if (!out.includes(e) && words.every((w) => k.includes(w) || e === w)) out.push(e);
  return out.slice(0, limit);
}

/** Put `e` first in a recents list of at most 24. */
export function pushRecent(list: string[], e: string, max = 24): string[] {
  return [e, ...list.filter((x) => x !== e)].slice(0, max);
}
