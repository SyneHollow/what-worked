// The seven emirates. A route covers "all" of them or a list such as "dubai,sharjah".
export const EMIRATES = ['abu_dhabi', 'dubai', 'sharjah', 'ajman', 'uaq', 'rak', 'fujairah'];

export function tidyEmirates(values) {
  const chosen = EMIRATES.filter((e) => values.includes(e));
  return !chosen.length || values.includes('all') || chosen.length === EMIRATES.length ? 'all' : chosen.join(',');
}

export const covers = (emirates, wanted) => !wanted || emirates === 'all' || emirates.split(',').includes(wanted);

// Names of the emirates and some of their best-known areas.
const WORDS = {
  abu_dhabi: /abu\s?dhabi|\bauh\b|al ain|khalifa city|al reem|reem island|yas island|saadiyat|mussafah|[أا]بو\s?ظبي|العين|مدينة خليفة|جزيرة الريم|مصفح/i,
  dubai: /\bdubai\b|\bdxb\b|\bdeira\b|bur dubai|\bjvc\b|\bjlt\b|\bjbr\b|marina|jumeirah|al barsha|business bay|al quoz|karama|mirdif|دبي|ديرة|جميرا|البرشاء|مردف/i,
  sharjah: /\bsharjah\b|الشارق[ةه]/i,
  ajman: /\bajman\b|عجمان/i,
  uaq: /umm al[ -]quwain|[أا]م القيوين/i,
  rak: /ras al[ -]khaimah|\brak\b|ر[أا]س الخيم[ةه]/i,
  fujairah: /\bfujairah\b|الفجير[ةه]/i,
};
export const mentioned = (text) => EMIRATES.filter((e) => WORDS[e].test(text));
