// TEST DATA. Every person, number and address here is made up.
// hide: must not survive cleaning. keep: must survive, because matching needs it.
export default [
  { text: 'Dear Ahmed Al Mansoori, your bill of AED 350.00 is due on 12/11/2026. Account number: 100234567.', hide: ['Ahmed', 'Mansoori', '100234567'], keep: ['AED 350.00', '12/11/2026'] },
  { text: 'Hi Priya, we charged you 49 AED for roaming. Call 050 123 4567.', hide: ['Priya', '050 123 4567'], keep: ['49 AED', 'roaming'] },
  { text: 'My name is Fatima Hassan and my number is +971 50 987 6543.', hide: ['Fatima', 'Hassan', '987 6543'], keep: ['number'] },
  { text: 'Please refund me. Email me at sara.k99@example.com. Regards,\nSara Khan', hide: ['sara.k99@example.com', 'Sara', 'Khan'], keep: ['refund'] },
  { text: 'Mr. John Smith, IBAN AE07 0331 2345 6789 0123 456 was debited AED 1,250.00.', hide: ['John', 'Smith', '0331 2345', '0123 456'], keep: ['AED 1,250.00'] },
  { text: 'My Emirates ID is 784-1990-1234567-1 and the landlord kept my AED 5000 deposit.', hide: ['784-1990', '1234567'], keep: ['AED 5000', 'deposit'] },
  { text: 'Card ending 4421 was charged twice. Full card 4111 1111 1111 1111.', hide: ['4421', '4111', '1111 1111'], keep: ['charged twice'] },
  { text: 'Customer name: Rajesh Kumar\nMobile: 0551234567\nAmount: AED 199.50', hide: ['Rajesh', 'Kumar', '0551234567'], keep: ['AED 199.50'] },
  { text: 'Contract no. AB-7788123 was cancelled on 2026-11-01 but billing continued.', hide: ['7788123'], keep: ['2026-11-01', 'billing continued'] },
  { text: 'Hello Noura, parcel AWB 123456789012 was marked delivered. Track at https://track.example.com/p/99887766', hide: ['Noura', '123456789012', 'example.com', '99887766'], keep: ['marked delivered'] },
  { text: 'Thanks,\nMichael Brown\nTel: 04-3456789', hide: ['Michael', 'Brown', '3456789'], keep: ['Thanks'] },
  { text: 'I spoke to Deepak Nair yesterday about reference REF: 55667788.', hide: ['Deepak', 'Nair', '55667788'], keep: ['yesterday'] },
  { text: 'عزيزي محمد، تم خصم 200 درهم من حسابك رقم ١٢٣٤٥٦٧٨٩.', hide: ['محمد', '١٢٣٤٥٦٧٨٩'], keep: ['200 درهم', 'تم خصم'] },
  { text: 'اسمي فاطمة علي ورقم هاتفي ٠٥٠١٢٣٤٥٦٧', hide: ['فاطمة', 'علي', '٠٥٠١٢٣٤٥٦٧'], keep: ['هاتفي'] },
  { text: 'السيد خالد المنصوري، فاتورتك بمبلغ 300 درهم. للتواصل: khalid@example.org', hide: ['خالد', 'المنصوري', 'khalid@example.org'], keep: ['300 درهم'] },
  { text: 'اسم العميل: يوسف إبراهيم\nالجوال: +971-55-222-3344', hide: ['يوسف', 'إبراهيم', '222-3344'], keep: ['الجوال'] },
  { text: 'hey ahmed can u call me on 0529998877 about the wrong charge', hide: ['ahmed', '0529998877'], keep: ['wrong charge'] },
  { text: 'From: Layla Haddad <layla.h@example.net>\nSubject: double charge of AED 75', hide: ['Layla', 'Haddad', 'layla.h@example.net'], keep: ['double charge', 'AED 75'] },
  { text: 'Account holder: Omar bin Rashid, account 9988776655, premise number 4455667.', hide: ['Omar', 'Rashid', '9988776655', '4455667'], keep: ['premise number'] },
  { text: 'Dr Ananya Iyer paid 800 AED on 3 March 2026. WhatsApp +44 7700 900123.', hide: ['Ananya', 'Iyer', '900123', '7700'], keep: ['800 AED', '3 March 2026'] },
  // Found while reading a photo of a bill: numbers printed in groups.
  { text: 'Customer name: Omar Testwala\nAccount number: 7719 3380 42\nTotal due AED 180.86', hide: ['Omar', '7719', '3380', ' 42'], keep: ['AED 180.86', 'Total due'] },
  { text: 'Invoice 55120 200 AED was paid twice. Contract no 88 120 77 ended on 12/11/2026.', hide: ['55120', '88 120', ' 77'], keep: ['200 AED', 'paid twice', '12/11/2026'] },
  { text: 'رقم الحساب: ٧٧١٩ ٣٣٨٠ ٤٢ والمبلغ ١٨٠ درهم', hide: ['٧٧١٩', '٣٣٨٠', '٤٢'], keep: ['١٨٠ درهم'] },
];
