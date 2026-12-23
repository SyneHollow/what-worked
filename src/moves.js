// The rules of the line: they reply, the person taps the reply, and one next move opens.
// Used by the browser and the server. It talks to nobody, and it never picks a reply.

// What they may say. The order is the order of the buttons.
export const REPLIES = ['wait', 'credit', 'policy', 'notus', 'proof', 'late', 'fault', 'part', 'closed', 'silent', 'yes'];
// The messages a problem needs: the first one, an answer to each reply but yes, and the official complaint.
export const ANSWERS = ['open', ...REPLIES.filter((r) => r !== 'yes'), 'complaint'];

// turns: what happened so far, as { who: 'me' or 'them', key }.
// Returns the message to send next, 'won' after a yes, or null while it is their move.
export function nextMove(turns) {
  if (!turns.length) return 'open';
  const last = turns.at(-1);
  if (last.who === 'me') return null;
  if (last.key === 'yes') return 'won';
  const answered = turns.some((x) => x.who === 'me' && x.key === last.key);
  const sent = turns.filter((x) => x.who === 'me').length;
  const complained = turns.some((x) => x.who === 'me' && x.key === 'complaint');
  // The same reply again, a closed case after an answer, or silence after the official complaint: talking to them is used up.
  return answered || (last.key === 'silent' && complained) || (last.key === 'closed' && sent > 1) ? 'complaint' : last.key;
}

// Could this line have happened under the rules above?
export function possible(answers, replies) {
  if (!answers.length || replies.length > answers.length || replies.length < answers.length - 1) return false;
  const turns = [];
  for (let i = 0; i < answers.length; i++) {
    if (nextMove(turns) !== answers[i]) return false;
    turns.push({ who: 'me', key: answers[i] });
    if (i < replies.length) turns.push({ who: 'them', key: replies[i] });
  }
  return true;
}

// Words that often come with each reply. They only move buttons to the front.
const SIGNS = {
  wait: [/\b(wait|allow|patien\w*|working days|business days|within \d+|soon|in progress|under review|looking into|investigat\w*|escalated)\b/gi, /انتظار|الصبر|أيام عمل|ايام عمل|قيد المراجعة|قريبا|سنتواصل/g],
  credit: [/\b(store credit|credit note|voucher|coupon|gift card|wallet|points|next purchase)\b/gi, /قسيمة|كوبون|رصيد|محفظة|نقاط/g],
  policy: [/\b(policy|policies|terms|conditions|non.?refundable|no refunds?|not refundable|final sale)\b/gi, /سياسة|سياستنا|الشروط|لا ترد|غير قابل للاسترداد/g],
  notus: [/\b(manufacturer|third party|another (company|department)|not our (problem|responsibility|issue)|courier|contact (the|your) (bank|supplier|brand|seller)|not responsible)\b/gi, /مسؤوليتنا|الشركة المصنعة|طرف ثالث|شركة التوصيل|لسنا مسؤولين/g],
  proof: [/\b(proof|receipt|invoice|screenshot|photos?|evidence|documents?|send (us|me)|provide)\b/gi, /إثبات|اثبات|الفاتورة|الإيصال|ايصال|صورة|مستند/g],
  late: [/\b(too late|expired|exceeded|(return|refund|warranty|complaint) (period|window)|deadline|out of warranty|past the|after \d+ days)\b/gi, /انتهت|انتهاء المدة|متأخر|تجاوز/g],
  fault: [/\b(misuse|mishandl\w*|your (fault|mistake|error)|damaged by|caused by you|wrong address|you (accepted|agreed|activated|subscribed|ordered))\b/gi, /سوء الاستخدام|سوء استخدام|خطأ منك|خطأك|بسببك/g],
  part: [/\b(partial(ly)?|part refund|half|\d+ ?% (refund|of)|deduct\w*|minus|goodwill)\b/gi, /جزئي|جزء من|نصف|خصم/g],
  closed: [/\b(closed|resolved|no further action|final (decision|answer|response)|cannot be reopened)\b/gi, /إغلاق|اغلاق|مغلق|تم الحل|قرار نهائي/g],
  silent: [],
  yes: [/\b(approved|refund (has been|is being|was) (approved|processed|issued)|we (will|have) refund\w*|has been (refunded|cancelled|reversed)|full refund)\b/gi, /تمت الموافقة|تم الاسترداد|سيتم رد|تم إلغاء|تم الغاء/g],
};

// Puts up to three replies in front when the pasted words point to them. All eleven always stay, and the person taps.
export function likely(text) {
  const score = Object.fromEntries(REPLIES.map((key) => [key, SIGNS[key].reduce((n, sign) => n + (String(text).match(sign)?.length ?? 0), 0)]));
  const first = REPLIES.filter((key) => score[key]).sort((a, b) => score[b] - score[a]).slice(0, 3);
  return { first, order: [...first, ...REPLIES.filter((key) => !first.includes(key))] };
}

// Does a message speak of a right, a law or a duty? Then it needs an official page and quote before it can be published.
const CLAIM = /\b(laws?|legal(ly)?|illegal(ly)?|unlawful|rights?|entitled|must|shall|obliged|obligations?|prohibit(s|ed)?|void|regulations?|decrees?|cabinet decision)\b/i;
const CLAIM_AR = /(?<!\p{L})[وفبلك]?(?:ال)?(?:قانون|حق|حقي|حقوق|حقوقي|يحق|يلتزم|ملزم|يجب|يحظر|محظور|لائحة|مرسوم|مادة|باطل|باطلا)(?!\p{L})/u;
export const claimsRight = (text) => CLAIM.test(String(text).replace(/\bput \w+ right\b/gi, '')) || CLAIM_AR.test(String(text).replace(/[\u064B-\u0652]/g, ''));
